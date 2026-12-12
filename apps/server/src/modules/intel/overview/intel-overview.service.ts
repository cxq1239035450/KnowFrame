/**
 * @file 情报中心概览服务
 * @description 为首页看板与首页助手统计情报中心数据：采集批次、情报资料、爆款内容与启用的行业配置数量，采集 / 校验 / 总结 / 画像失败数与 Bot 评分表健康度，最近的采集批次、近 7 天趋势，供首页助手建议采集或重新校验的只读上下文快照，以及顶部通知铃铛的采集 / 总结 / 画像任务动态。由 IntelModule 导出给首页模块。
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In, IsNull, MoreThanOrEqual, Not, Repository } from 'typeorm'
import {
  AudiencePersonaStatus,
  BotReviewStatus,
  type DashboardOverview,
  IntelCollectionStatus,
  type TaskActivityGroup,
  TrendSummaryStatus,
} from '@knowframe/shared'
import { countByDay, type DayRange } from '@utils/day-range.util'
import { groupTaskActivities } from '@utils/task-activity.util'
import { IntelAudiencePersonaEntity } from '../entities/intel-audience-persona.entity'
import { IntelCollectionEntity } from '../entities/intel-collection.entity'
import { IntelItemEntity } from '../entities/intel-item.entity'
import { IntelSocialVideoEntity } from '../entities/intel-social-video.entity'
import { IntelTopicEntity } from '../entities/intel-topic.entity'
import {
  buildRetryableCollectionReason,
  type IntelAssistantSnapshot,
  toIntelOverview,
} from './intel-overview'
import { collectionTask, personaTask, trendSummaryTask } from './intel-task-activities'

const SNAPSHOT_TOPIC_LIMIT = 10
const SNAPSHOT_COLLECTION_SCAN_LIMIT = 30
const SNAPSHOT_RETRYABLE_LIMIT = 6

@Injectable()
export class IntelOverviewService {
  constructor(
    @InjectRepository(IntelCollectionEntity)
    private readonly collectionRepository: Repository<IntelCollectionEntity>,
    @InjectRepository(IntelItemEntity)
    private readonly itemRepository: Repository<IntelItemEntity>,
    @InjectRepository(IntelSocialVideoEntity)
    private readonly socialVideoRepository: Repository<IntelSocialVideoEntity>,
    @InjectRepository(IntelTopicEntity)
    private readonly topicRepository: Repository<IntelTopicEntity>,
    @InjectRepository(IntelAudiencePersonaEntity)
    private readonly personaRepository: Repository<IntelAudiencePersonaEntity>,
  ) {}

  async overview(range: DayRange, activityLimit: number): Promise<DashboardOverview> {
    const [
      collectionCount,
      itemCount,
      socialVideoCount,
      enabledTopicCount,
      failedCollectionCount,
      failedReviewCount,
      failedSummaryCount,
      failedPersonaCount,
      recentCollections,
      reviewedCollections,
      itemTrend,
      socialVideoTrend,
    ] = await Promise.all([
      this.collectionRepository.count(),
      this.itemRepository.count(),
      this.socialVideoRepository.count(),
      this.topicRepository.count({ where: { enabled: true } }),
      this.collectionRepository.count({ where: { status: IntelCollectionStatus.FAILED } }),
      this.collectionRepository.count({ where: { reviewStatus: BotReviewStatus.FAILED } }),
      this.collectionRepository.count({ where: { summaryStatus: TrendSummaryStatus.FAILED } }),
      this.personaRepository.count({ where: { status: AudiencePersonaStatus.FAILED } }),
      this.collectionRepository.find({
        order: { createdAt: 'DESC', id: 'DESC' },
        take: activityLimit,
      }),
      this.collectionRepository.find({
        select: { id: true, reviewScorecard: true },
        where: { reviewScorecard: Not(IsNull()) },
      }),
      countByDay(this.itemRepository.createQueryBuilder('t'), 't.createdAt', range),
      countByDay(this.socialVideoRepository.createQueryBuilder('t'), 't.firstSeenAt', range),
    ])
    return toIntelOverview({
      collectionCount,
      itemCount,
      socialVideoCount,
      enabledTopicCount,
      failedCollectionCount,
      failedReviewCount,
      failedSummaryCount,
      failedPersonaCount,
      recentCollections,
      scorecards: reviewedCollections.map(item => item.reviewScorecard),
      itemTrend,
      socialVideoTrend,
    })
  }

  /** 只读：提供启用的行业采集配置与需要重新校验的批次摘要，供首页助手组织可执行建议 */
  async assistantSnapshot(): Promise<IntelAssistantSnapshot> {
    const [topics, recentCollections] = await Promise.all([
      this.topicRepository.find({
        where: { enabled: true },
        order: { createdAt: 'ASC', id: 'ASC' },
        take: SNAPSHOT_TOPIC_LIMIT,
      }),
      this.collectionRepository.find({
        order: { createdAt: 'DESC', id: 'DESC' },
        take: SNAPSHOT_COLLECTION_SCAN_LIMIT,
      }),
    ])
    const retryableCollections = recentCollections
      .flatMap(collection => {
        // retryReview 接口只允许校验失败或后置步骤报错的已完成批次重新校验
        const reason = buildRetryableCollectionReason({
          status: collection.status,
          kind: collection.kind,
          itemCount: collection.itemCount,
          newItemCount: collection.newItemCount,
          reviewFailed: collection.reviewStatus === BotReviewStatus.FAILED,
          reviewError: collection.reviewError,
          error: collection.error,
          reviewScorecard: null,
        })
        if (!reason) return []
        return [
          {
            id: collection.id,
            kind: collection.kind,
            terms: [...collection.keywords, ...collection.hashtags].slice(0, 5),
            reason,
          },
        ]
      })
      .slice(0, SNAPSHOT_RETRYABLE_LIMIT)

    return {
      topics: topics.map(topic => ({
        id: topic.id,
        name: topic.name,
        keywords: topic.keywords,
        hashtags: topic.hashtags,
        placements: topic.placements,
        market: topic.market,
        language: topic.language,
      })),
      retryableCollections,
    }
  }
  /** 只读：运行中与 since 之后结束的采集、爆款规律总结与画像推断，供顶部通知铃铛 */
  async taskActivities(since: Date, limit: number): Promise<TaskActivityGroup> {
    const select = {
      id: true,
      kind: true,
      status: true,
      keywords: true,
      hashtags: true,
      itemCount: true,
      newItemCount: true,
      error: true,
      summaryStatus: true,
      summaryAttempt: true,
      summaryError: true,
      createdAt: true,
      updatedAt: true,
    } as const
    const personaSelect = {
      id: true,
      placement: true,
      market: true,
      language: true,
      status: true,
      error: true,
      createdAt: true,
      updatedAt: true,
    } as const
    const recent = MoreThanOrEqual(since)
    const order = { updatedAt: 'DESC', id: 'DESC' } as const
    const [collections, summaries, personas] = await Promise.all([
      this.collectionRepository.find({
        select,
        where: [
          { status: In([IntelCollectionStatus.COLLECTING, IntelCollectionStatus.REVIEWING]) },
          {
            status: In([IntelCollectionStatus.COMPLETED, IntelCollectionStatus.FAILED]),
            updatedAt: recent,
          },
        ],
        order,
        take: limit * 2,
      }),
      this.collectionRepository.find({
        select,
        where: [
          { summaryStatus: TrendSummaryStatus.GENERATING },
          {
            summaryStatus: In([TrendSummaryStatus.COMPLETED, TrendSummaryStatus.FAILED]),
            updatedAt: recent,
          },
        ],
        order,
        take: limit * 2,
      }),
      this.personaRepository.find({
        select: personaSelect,
        where: [
          { status: AudiencePersonaStatus.GENERATING },
          {
            status: In([AudiencePersonaStatus.COMPLETED, AudiencePersonaStatus.FAILED]),
            updatedAt: recent,
          },
        ],
        order,
        take: limit * 2,
      }),
    ])
    return groupTaskActivities(
      [
        ...collections.map(collectionTask),
        ...summaries.flatMap(row => trendSummaryTask(row) ?? []),
        ...personas.map(personaTask),
      ],
      limit,
    )
  }
}
