/**
 * @file 爆款内容采集服务
 * @description 执行爆款内容采集批次（由 IntelCollectService 按批次类型调用）：按批次的关键词、Hashtag、版位、市场与语言（及关联的行业采集配置名称）组织提示词交给 Agent 联网采集（幂等键 <批次 id>-social）→ 规范化（丢弃编造、跨版位的链接与标签不足的内容）→ 按 url_key 写入新内容（记录批次的配置、市场与语言）、合并已有内容（只用非空的新数据覆盖）→ 条件更新批次（有内容进入 bot 校验并开始生成爆款规律总结，否则直接完成）。不提交入库审批；内容只作为用户画像与爆款规律总结的依据。重试时上一次已写入的内容仍计入本批次。
 */
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { UnrecoverableError } from 'bullmq'
import { In, Repository } from 'typeorm'
import {
  BotReviewStatus,
  IntelCollectionStatus,
  SocialVideoSource,
  TrendSummaryStatus,
} from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import { IntelCollectionEntity } from '../entities/intel-collection.entity'
import { IntelSocialVideoEntity } from '../entities/intel-social-video.entity'
import { IntelTopicEntity } from '../entities/intel-topic.entity'
import { buildSocialCollectPrompt, socialVideosJsonSchema } from './social-collect-prompt'
import {
  type NormalizedSocialVideo,
  normalizeSocialVideos,
  SocialVideosError,
} from './social-normalize'

export const socialCollectKey = (collectionId: string): string => `${collectionId}-social`

/** 已有内容再次采集到时的更新内容：空的新值不覆盖已有数据；所属配置、市场与语言保持首次采集时的取值 */
export function socialVideoMergePatch(
  video: NormalizedSocialVideo,
  collectionId: string,
  now: Date,
): Partial<IntelSocialVideoEntity> {
  return {
    lastCollectionId: collectionId,
    lastSeenAt: now,
    title: video.title,
    ...(video.description && { description: video.description }),
    ...(video.accountName && { accountName: video.accountName }),
    ...(video.accountUrl && { accountUrl: video.accountUrl }),
    ...(video.publishedAt && { publishedAt: new Date(video.publishedAt) }),
    ...(video.durationSec !== null && { durationSec: video.durationSec }),
    ...(video.hookSummary && { hookSummary: video.hookSummary }),
    ...(video.hashtags.length > 0 && { hashtags: video.hashtags }),
    contentTags: video.contentTags,
    ...(video.popularityReason && { popularityReason: video.popularityReason }),
    // 核对过页面的数据不会被之后的搜索摘录降级
    ...(video.dataSource === SocialVideoSource.PAGE && { dataSource: SocialVideoSource.PAGE }),
    ...(video.sampleComments.length > 0 && { sampleComments: video.sampleComments }),
    ...(video.views !== null && { views: video.views }),
    ...(video.likes !== null && { likes: video.likes }),
    ...(video.comments !== null && { comments: video.comments }),
    ...(video.shares !== null && { shares: video.shares }),
  }
}

@Injectable()
export class SocialCollectService {
  private readonly logger = new Logger(SocialCollectService.name)
  private readonly maxVideos: number
  private readonly timeoutMs: number

  constructor(
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    @InjectRepository(IntelTopicEntity)
    private readonly topicRepository: Repository<IntelTopicEntity>,
    @InjectRepository(IntelSocialVideoEntity)
    private readonly videoRepository: Repository<IntelSocialVideoEntity>,
    @InjectRepository(IntelCollectionEntity)
    private readonly collectionRepository: Repository<IntelCollectionEntity>,
    config: ConfigService<Env, true>,
  ) {
    this.maxVideos = config.get('INTEL_SOCIAL_MAX_VIDEOS', { infer: true })
    this.timeoutMs = config.get('INTEL_SOCIAL_TIMEOUT_MS', { infer: true })
  }

  /** 只处理采集中的批次，由调用方保证 */
  async run(collection: IntelCollectionEntity): Promise<IntelCollectionEntity> {
    if (collection.placements.length === 0) {
      throw new UnrecoverableError('采集批次没有要采集的版位')
    }
    if (collection.keywords.length + collection.hashtags.length === 0) {
      throw new UnrecoverableError('采集批次没有关键词或 Hashtag')
    }
    const topic = collection.topicId
      ? await this.topicRepository.findOne({ where: { id: collection.topicId } })
      : null

    const result = await this.agent.collectSocialVideos({
      idempotencyKey: socialCollectKey(collection.id),
      prompt: buildSocialCollectPrompt({
        topicName: topic?.name ?? null,
        keywords: collection.keywords,
        hashtags: collection.hashtags,
        placements: collection.placements,
        market: collection.market,
        language: collection.language,
        maxVideos: this.maxVideos,
        // 用批次创建时间换算相对发布时间，使重试得到相同的提示词
        referenceNow: collection.createdAt,
      }),
      outputSchema: socialVideosJsonSchema(collection.placements, this.maxVideos),
      timeoutMs: this.timeoutMs,
    })
    const normalized = this.normalize(result.output, collection)
    const rows = await this.upsert(collection, normalized.videos, new Date())
    // 按首次采集批次计数而不是用本次插入数：重试时上一次已写入的视频仍属于本批次
    const newItemCount = rows.filter(row => row.firstCollectionId === collection.id).length

    const changes: Partial<IntelCollectionEntity> =
      rows.length > 0
        ? {
            status: IntelCollectionStatus.REVIEWING,
            reviewStatus: BotReviewStatus.PENDING,
            reviewAttempt: 1,
            reviewUpdatedAt: new Date(),
            summaryStatus: TrendSummaryStatus.GENERATING,
            summaryAttempt: 1,
          }
        : { status: IntelCollectionStatus.COMPLETED }
    const update = await this.collectionRepository.update(
      { id: collection.id, status: IntelCollectionStatus.COLLECTING },
      {
        ...changes,
        engine: result.engine,
        itemCount: rows.length,
        newItemCount,
        videoIds: rows.map(row => row.id),
        error: null,
      },
    )
    this.logger.log({
      msg: '爆款内容采集完成',
      collectionId: collection.id,
      engine: result.engine,
      received: normalized.received,
      dropped: normalized.problems.length,
      itemCount: rows.length,
      newItemCount,
      applied: Boolean(update.affected),
    })
    return (await this.collectionRepository.findOne({ where: { id: collection.id } })) ?? collection
  }

  private normalize(
    output: Record<string, unknown>,
    collection: IntelCollectionEntity,
  ): ReturnType<typeof normalizeSocialVideos> {
    try {
      const normalized = normalizeSocialVideos(output, {
        placements: collection.placements,
        maxVideos: this.maxVideos,
      })
      if (normalized.problems.length > 0) {
        this.logger.warn({
          msg: '丢弃不合格的爆款内容',
          collectionId: collection.id,
          dropped: normalized.problems.length,
          problems: normalized.problems.slice(0, 5),
        })
      }
      return normalized
    } catch (error) {
      // 同样的采集要求重试大概率得到同样不合格的结果
      if (error instanceof SocialVideosError) throw new UnrecoverableError(error.message)
      throw error
    }
  }

  /** 返回与 videos 顺序一致的内容行（新写入或已存在） */
  private async upsert(
    collection: IntelCollectionEntity,
    videos: NormalizedSocialVideo[],
    now: Date,
  ): Promise<IntelSocialVideoEntity[]> {
    if (videos.length === 0) return []
    const collectionId = collection.id
    await this.videoRepository
      .createQueryBuilder()
      .insert()
      .into(IntelSocialVideoEntity)
      .values(
        videos.map(video => ({
          topicId: collection.topicId,
          platform: video.platform,
          placement: video.placement,
          market: collection.market,
          language: collection.language,
          url: video.url,
          urlKey: video.urlKey,
          accountName: video.accountName,
          accountUrl: video.accountUrl,
          title: video.title,
          description: video.description,
          publishedAt: video.publishedAt ? new Date(video.publishedAt) : null,
          durationSec: video.durationSec,
          hookSummary: video.hookSummary,
          hashtags: video.hashtags,
          contentTags: video.contentTags,
          views: video.views,
          likes: video.likes,
          comments: video.comments,
          shares: video.shares,
          sampleComments: video.sampleComments,
          popularityReason: video.popularityReason,
          dataSource: video.dataSource,
          firstCollectionId: collectionId,
          lastCollectionId: collectionId,
          firstSeenAt: now,
          lastSeenAt: now,
        })),
      )
      // 已采集过的内容（以及并发写入的同一内容）由唯一索引跳过，随后合并数据
      .orIgnore()
      .execute()

    const rows = await this.videoRepository.find({
      where: { urlKey: In(videos.map(video => video.urlKey)) },
    })
    const byKey = new Map(rows.map(row => [row.urlKey, row]))
    for (const video of videos) {
      const row = byKey.get(video.urlKey)
      if (!row || row.firstCollectionId === collectionId) continue
      await this.videoRepository.update(
        { id: row.id },
        socialVideoMergePatch(video, collectionId, now),
      )
    }
    return videos.flatMap(video => byKey.get(video.urlKey) ?? [])
  }
}
