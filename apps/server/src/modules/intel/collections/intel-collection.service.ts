/**
 * @file 采集批次服务
 * @description 采集批次的创建与下发（手动或定时触发；热点资讯或爆款内容）、查询与重新校验。创建时固定当前企业并保存批次，再按确定性 jobId 投递采集任务，投递失败时把批次标记为 failed；定时采集在企业内按 schedule_key 复用同一执行时刻已有的批次。热点资讯批次只采集行业动态。手动发起采集时请求中的关键词、Hashtag、版位、市场与语言原样使用，关联的行业采集配置必须存在；爆款内容批次记录新内容自动拆解的补充维度与检索策略（请求未指定时取配置的取值）。重新校验只允许校验失败、提交入库审批（或生成画像）失败或校验中断（队列中已无当前轮次任务）的批次，先条件推进 reviewAttempt 再投递校验任务；重新生成爆款规律总结只允许已采集到内容且当前一轮不在执行的爆款内容批次，先条件推进 summaryAttempt 再投递总结任务。
 */
import { randomUUID } from 'crypto'
import { InjectQueue } from '@nestjs/bullmq'
import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { Repository } from 'typeorm'
import {
  ALL_SOCIAL_SEARCH_STRATEGIES,
  ALL_VIDEO_ANALYSIS_ASPECTS,
  BotReviewStatus,
  type CreateIntelCollectionRequest,
  type CreateSocialCollectionRequest,
  type IntelCollection,
  IntelCollectionKind,
  type IntelCollectionListQuery,
  IntelCollectionStatus,
  IntelCollector,
  IntelSourceType,
  IntelTrigger,
  type OutputLanguage,
  type PageResult,
  type PublishMarket,
  type SocialPlacement,
  type SocialSearchStrategy,
  TrendSummaryStatus,
  type VideoAnalysisAspect,
} from '@knowframe/shared'
import { workspaceJob } from '@common/workspace/workspace-job'
import { workspaceProfileId } from '@common/workspace/workspace-owner'
import { JobName, QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { EnterpriseProfileQueryService } from '@modules/enterprise/profiles/enterprise-profile-query.service'
import { isUniqueViolation } from '@utils/db-error.util'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { isLiveJobState, toErrorMessage } from '@utils/queue-job.util'
import { IntelCollectorService } from '../collectors/intel-collector.service'
import { IntelCollectionEntity } from '../entities/intel-collection.entity'
import { IntelTopicEntity } from '../entities/intel-topic.entity'
import { toIntelCollectionView } from '../intel.mapper'
import {
  collectJobId,
  type IntelCollectJobData,
  type IntelReviewJobData,
  reviewJobId,
  summaryJobId,
} from '../intel.types'
import { TrendSummaryService } from '../summaries/trend-summary.service'
import { loadTopicNames, topicNameOf } from '../topics/topic-names'

/** 热点资讯批次的来源类型：只采集行业动态；竞品与参考类型仅保留用于展示历史资料 */
export const NEWS_SOURCE_TYPES: IntelSourceType[] = [IntelSourceType.INDUSTRY]

/** 批次的采集范围：关联的行业采集配置、结合的企业画像、关键词、Hashtag、来源类型、版位、新内容自动拆解的补充维度、检索策略、市场与语言 */
export interface CollectionScope {
  topicId: string | null
  /** 结合的企业画像；创建批次时用当前工作空间补齐 */
  profileId: string | null
  keywords: string[]
  hashtags: string[]
  sourceTypes: IntelSourceType[]
  placements: SocialPlacement[]
  analysisAspects: VideoAnalysisAspect[]
  /** 爆款内容采集使用的检索策略；热点资讯为空 */
  searchStrategies: SocialSearchStrategy[]
  market: PublishMarket
  language: OutputLanguage | null
}

interface NewCollection extends CollectionScope {
  kind: IntelCollectionKind
  trigger: IntelTrigger
  scheduleKey: string | null
}

/** 定时采集的批次内容，由定时采集服务按到期的执行时刻组织 */
export interface ScheduledCollectionInput extends CollectionScope {
  /** <本地日期>-<HHmm>-<配置 id>-<类型>，同一执行时刻同一配置同一类型只创建一次 */
  scheduleKey: string
  kind: IntelCollectionKind
}

@Injectable()
export class IntelCollectionService {
  private readonly logger = new Logger(IntelCollectionService.name)

  constructor(
    @InjectRepository(IntelCollectionEntity)
    private readonly collectionRepository: Repository<IntelCollectionEntity>,
    @InjectQueue(QueueName.INTEL)
    private readonly intelQueue: Queue<IntelCollectJobData | IntelReviewJobData>,
    private readonly collector: IntelCollectorService,
    @InjectRepository(IntelTopicEntity)
    private readonly topicRepository: Repository<IntelTopicEntity>,
    private readonly trendSummary: TrendSummaryService,
    private readonly enterpriseProfiles: EnterpriseProfileQueryService,
  ) {}

  /** 手动发起热点资讯采集：关联的行业采集配置不存在返回 404；指定的企业画像必须已生成完成 */
  async create(request: CreateIntelCollectionRequest): Promise<IntelCollection> {
    await this.assertTopicExists(request.topicId)
    await this.assertProfileReady(request.profileId)
    const collection = await this.insert(
      manualCollection(IntelCollectionKind.NEWS, {
        topicId: request.topicId,
        profileId: request.profileId,
        keywords: request.keywords,
        hashtags: [],
        sourceTypes: NEWS_SOURCE_TYPES,
        placements: [],
        analysisAspects: [],
        searchStrategies: [],
        market: request.market,
        language: request.language,
      }),
    )
    await this.enqueueCollect(collection)
    return this.get(collection.id)
  }

  /** 手动发起爆款内容采集：关联的行业采集配置不存在返回 404；未指定补充维度或检索策略时取配置的取值，没有配置时全部启用 */
  async createSocial(request: CreateSocialCollectionRequest): Promise<IntelCollection> {
    const topic = await this.findTopic(request.topicId)
    await this.assertProfileReady(request.profileId)
    const collection = await this.insert(
      manualCollection(IntelCollectionKind.SOCIAL, {
        topicId: request.topicId,
        profileId: request.profileId,
        keywords: request.keywords,
        hashtags: request.hashtags,
        sourceTypes: [],
        placements: request.placements,
        analysisAspects: request.analysisAspects ??
          topic?.analysisAspects ?? [...ALL_VIDEO_ANALYSIS_ASPECTS],
        searchStrategies: request.searchStrategies ??
          topic?.searchStrategies ?? [...ALL_SOCIAL_SEARCH_STRATEGIES],
        market: request.market,
        language: request.language,
      }),
    )
    await this.enqueueCollect(collection)
    return this.get(collection.id)
  }

  /**
   * 定时采集：同一 scheduleKey 只创建一个批次；批次仍在采集中时重新投递（按 jobId 去重），
   * 使上一次投递失败或进程中断后重跑能够恢复。
   */
  async startScheduled(input: ScheduledCollectionInput): Promise<IntelCollectionEntity> {
    let collection = await this.collectionRepository.findOne({
      where: { scheduleKey: input.scheduleKey },
    })
    if (!collection) {
      try {
        collection = await this.insert({
          ...input,
          trigger: IntelTrigger.SCHEDULE,
        })
      } catch (error) {
        if (!isUniqueViolation(error)) throw error
        collection = await this.collectionRepository.findOne({
          where: { scheduleKey: input.scheduleKey },
        })
        if (!collection) throw error
      }
    }
    if (collection.status === IntelCollectionStatus.COLLECTING) {
      await this.enqueueCollect(collection)
    }
    return collection
  }

  async list(query: IntelCollectionListQuery): Promise<PageResult<IntelCollection>> {
    const [collections, total] = await this.collectionRepository.findAndCount({
      where: {
        ...(query.status && { status: query.status }),
        ...(query.kind && { kind: query.kind }),
        ...(query.trigger && { trigger: query.trigger }),
        ...(query.topicId && { topicId: query.topicId }),
      },
      order: { createdAt: 'DESC', id: 'DESC' },
      ...toSkipTake(query),
    })
    const names = await loadTopicNames(
      this.topicRepository,
      collections.map(item => item.topicId),
    )
    const views = await Promise.all(
      collections.map(item => this.toView(item, topicNameOf(names, item.topicId))),
    )
    return toPageResult(views, total, query)
  }

  async get(id: string): Promise<IntelCollection> {
    const collection = await this.findOrFail(id)
    const names = await loadTopicNames(this.topicRepository, [collection.topicId])
    return this.toView(collection, topicNameOf(names, collection.topicId))
  }

  async retryReview(id: string): Promise<IntelCollection> {
    const collection = await this.findOrFail(id)
    await this.assertReviewRetryable(collection)

    const attempt = collection.reviewAttempt + 1
    const result = await this.collectionRepository.update(
      { id, status: collection.status, reviewAttempt: collection.reviewAttempt },
      {
        status: IntelCollectionStatus.REVIEWING,
        reviewStatus: BotReviewStatus.PENDING,
        reviewAttempt: attempt,
        reviewScorecard: null,
        reviewError: null,
        reviewUpdatedAt: new Date(),
        error: null,
      },
    )
    if (!result.affected) {
      throw BusinessException.invalidState('该采集批次已被其他请求重新校验，请刷新后重试')
    }

    try {
      await this.intelQueue.add(JobName.INTEL_REVIEW, workspaceJob({ collectionId: id, attempt }), {
        jobId: reviewJobId(id, attempt),
      })
    } catch (error) {
      await this.collectionRepository.update(
        {
          id,
          status: IntelCollectionStatus.REVIEWING,
          reviewAttempt: attempt,
          reviewStatus: BotReviewStatus.PENDING,
        },
        {
          status: IntelCollectionStatus.COMPLETED,
          reviewStatus: BotReviewStatus.FAILED,
          reviewError: toErrorMessage(error, '下发校验失败：'),
          reviewUpdatedAt: new Date(),
        },
      )
      throw error
    }
    this.logger.log({ msg: '已重新提交采集批次校验', collectionId: id, attempt })
    return this.get(id)
  }

  /**
   * 重新生成爆款规律总结：只允许已采集到内容的爆款内容批次，当前一轮仍在排队或执行时返回 409。
   * 先条件推进 summaryAttempt 并清空上一轮结果，再投递总结任务；投递失败时把总结标记为 failed。
   */
  async retrySummary(id: string): Promise<IntelCollection> {
    const collection = await this.findOrFail(id)
    if (collection.kind !== IntelCollectionKind.SOCIAL) {
      throw BusinessException.invalidState('只有爆款内容批次可以生成爆款规律总结')
    }
    if (
      collection.status === IntelCollectionStatus.COLLECTING ||
      collection.status === IntelCollectionStatus.FAILED
    ) {
      throw BusinessException.invalidState('采集尚未成功完成，不能生成爆款规律总结')
    }
    if (collection.itemCount === 0) {
      throw BusinessException.invalidState('该采集批次没有采集到内容，无法生成爆款规律总结')
    }
    if (await this.isSummaryRunning(collection)) {
      throw BusinessException.invalidState('爆款规律总结正在生成中，请稍后再试')
    }

    const attempt = collection.summaryAttempt + 1
    const result = await this.collectionRepository.update(
      { id, summaryAttempt: collection.summaryAttempt },
      {
        summaryStatus: TrendSummaryStatus.GENERATING,
        summaryAttempt: attempt,
        trendSummary: null,
        summaryError: null,
        summaryCandidateId: null,
      },
    )
    if (!result.affected) {
      throw BusinessException.invalidState('该采集批次已被其他请求重新生成总结，请刷新后重试')
    }
    try {
      await this.trendSummary.enqueue(id, attempt)
    } catch (error) {
      await this.collectionRepository.update(
        { id, summaryStatus: TrendSummaryStatus.GENERATING, summaryAttempt: attempt },
        {
          summaryStatus: TrendSummaryStatus.FAILED,
          summaryError: toErrorMessage(error, '下发爆款规律总结失败：'),
        },
      )
      throw error
    }
    this.logger.log({ msg: '已重新提交爆款规律总结', collectionId: id, attempt })
    return this.get(id)
  }

  private async insert(input: NewCollection): Promise<IntelCollectionEntity> {
    const collection = this.collectionRepository.create({
      id: randomUUID(),
      kind: input.kind,
      trigger: input.trigger,
      scheduleKey: input.scheduleKey,
      topicId: input.topicId,
      profileId: workspaceProfileId(input.profileId),
      keywords: input.keywords,
      hashtags: input.hashtags,
      sourceTypes: input.sourceTypes,
      placements: input.placements,
      analysisAspects: input.analysisAspects,
      searchStrategies: input.searchStrategies,
      market: input.market,
      language: input.language,
      videoIds: [],
      // 爆款内容只能由 Agent 联网采集，不受 INTEL_COLLECTOR 影响
      collector:
        input.kind === IntelCollectionKind.SOCIAL ? IntelCollector.AGENT : this.collector.mode,
      engine: null,
      status: IntelCollectionStatus.COLLECTING,
      error: null,
      itemCount: 0,
      newItemCount: 0,
      reviewStatus: BotReviewStatus.PENDING,
      reviewScorecard: null,
      reviewError: null,
      reviewAttempt: 0,
      reviewUpdatedAt: null,
      candidateCount: 0,
      personaCount: 0,
      summaryStatus: TrendSummaryStatus.NONE,
      summaryAttempt: 0,
      trendSummary: null,
      summaryError: null,
      summaryCandidateId: null,
    })
    await this.collectionRepository.insert(collection)
    this.logger.log({
      msg: '已创建采集批次',
      collectionId: collection.id,
      kind: input.kind,
      trigger: input.trigger,
      topicId: input.topicId,
      collector: collection.collector,
    })
    return collection
  }

  /** 批次已落库，再投递采集任务；投递失败时批次标记为 failed，避免停在没有队列任务的采集中 */
  private async enqueueCollect(collection: IntelCollectionEntity): Promise<void> {
    const data: IntelCollectJobData = {
      collectionId: collection.id,
      keywords: collection.keywords,
      sourceTypes: collection.sourceTypes,
    }
    try {
      await this.intelQueue.add(JobName.INTEL_COLLECT, workspaceJob(data), {
        jobId: collectJobId(collection),
      })
    } catch (error) {
      await this.collectionRepository.update(
        { id: collection.id, status: IntelCollectionStatus.COLLECTING },
        { status: IntelCollectionStatus.FAILED, error: toErrorMessage(error, '下发采集失败：') },
      )
      throw error
    }
  }

  private async assertReviewRetryable(collection: IntelCollectionEntity): Promise<void> {
    if (
      collection.status === IntelCollectionStatus.COLLECTING ||
      collection.status === IntelCollectionStatus.FAILED
    ) {
      throw BusinessException.invalidState('采集尚未成功完成，不能校验')
    }
    // 爆款内容批次只要采集到内容（含之前采集过的）就会校验并生成画像
    const reviewable =
      collection.kind === IntelCollectionKind.SOCIAL
        ? collection.itemCount
        : collection.newItemCount
    if (reviewable === 0) {
      throw BusinessException.invalidState('该采集批次没有新资料，无需校验')
    }
    if (await this.isReviewRunning(collection)) {
      throw BusinessException.invalidState('该采集批次正在校验中，请稍后再试')
    }
    const retryable =
      collection.status === IntelCollectionStatus.REVIEWING ||
      collection.reviewStatus === BotReviewStatus.FAILED ||
      collection.error !== null
    if (!retryable) throw BusinessException.invalidState('该采集批次已校验完成，无需重新校验')
  }

  /** 校验中的批次以当前 reviewAttempt 对应的队列任务是否还在排队或执行来判断 */
  private async isReviewRunning(collection: IntelCollectionEntity): Promise<boolean> {
    if (collection.status !== IntelCollectionStatus.REVIEWING || collection.reviewAttempt < 1) {
      return false
    }
    const state = await this.intelQueue.getJobState(
      reviewJobId(collection.id, collection.reviewAttempt),
    )
    return isLiveJobState(state)
  }

  private async isSummaryRunning(collection: IntelCollectionEntity): Promise<boolean> {
    if (
      collection.summaryStatus !== TrendSummaryStatus.GENERATING ||
      collection.summaryAttempt < 1
    ) {
      return false
    }
    const state = await this.intelQueue.getJobState(
      summaryJobId(collection.id, collection.summaryAttempt),
    )
    return isLiveJobState(state)
  }

  private async toView(
    collection: IntelCollectionEntity,
    topicName: string | null,
  ): Promise<IntelCollection> {
    const [reviewRunning, summaryRunning] = await Promise.all([
      this.isReviewRunning(collection),
      this.isSummaryRunning(collection),
    ])
    return toIntelCollectionView(collection, { reviewRunning, summaryRunning }, topicName)
  }

  private async assertTopicExists(topicId: string | null): Promise<void> {
    await this.findTopic(topicId)
  }

  /** 手动指定的画像需属于当前空间且已完成；省略时在入库前固定归属。 */
  private async assertProfileReady(profileId: string | null): Promise<void> {
    if (profileId)
      await this.enterpriseProfiles.resolveContentForPrompt(workspaceProfileId(profileId))
  }

  private async findTopic(topicId: string | null): Promise<IntelTopicEntity | null> {
    if (!topicId) return null
    const topic = await this.topicRepository.findOne({ where: { id: topicId } })
    if (!topic) throw BusinessException.notFound('行业采集配置', topicId)
    return topic
  }

  private async findOrFail(id: string): Promise<IntelCollectionEntity> {
    const collection = await this.collectionRepository.findOne({ where: { id } })
    if (!collection) throw BusinessException.notFound('采集批次', id)
    return collection
  }
}

function manualCollection(kind: IntelCollectionKind, scope: CollectionScope): NewCollection {
  return { ...scope, kind, trigger: IntelTrigger.MANUAL, scheduleKey: null }
}
