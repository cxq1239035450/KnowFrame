/**
 * @file 爆款内容采集服务
 * @description 执行爆款内容采集批次（由 IntelCollectService 按批次类型调用）：按批次的关键词、Hashtag、版位、市场与语言（及关联的行业采集配置名称）组织提示词交给 Agent 联网采集（幂等键 <批次 id>-social；结合批次所属工作空间已完成的企业画像优化结果，命中画像“不想要的内容”的条目再确定性丢弃；按批次的检索策略附上近期已采集链接、轮换搜索角度与关键词顺序、画像扩充搜索词，均只依赖批次创建前的数据与批次 id，重试时提示词不变）；Agent 边采边交的条目随时规范化写入并记到采集中的批次上，中途失败时按已写入的内容结束采集（completeWithPartial）→ 规范化（丢弃编造、跨版位的链接与标签不足的内容）→ 按 url_key 写入新内容（记录批次的配置、市场与语言）、合并已有内容（只用非空的新数据覆盖）→ 条件更新批次（有内容进入 bot 校验并开始生成爆款规律总结，否则直接完成）→ 有首次采集到的内容时发布 intel.social.collected 事件（由首页 worker 发起自动拆解）。不提交入库审批；内容只作为用户画像与爆款规律总结的依据。重试时上一次已写入的内容仍计入本批次。完整和中断批次分别记录 Agent 的产出反馈。
 */
import { Inject, Injectable, Logger, Optional } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { EventEmitter2 } from '@nestjs/event-emitter'
import { InjectRepository } from '@nestjs/typeorm'
import { UnrecoverableError } from 'bullmq'
import { In, LessThan, Repository } from 'typeorm'
import {
  AgentFeedbackKind,
  AgentOperation,
  BotReviewStatus,
  buildEnterpriseProfileDigest,
  IntelCollectionStatus,
  IntelCollector,
  SocialSearchStrategy,
  SocialVideoSource,
  TrendSummaryStatus,
} from '@knowframe/shared'
import { AgentTraceService } from '@common/agent-trace/agent-trace.service'
import type { Env } from '@configs/env.config'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import { EnterpriseProfileQueryService } from '@modules/enterprise/profiles/enterprise-profile-query.service'
import { IntelCollectionEntity } from '../entities/intel-collection.entity'
import { IntelSocialVideoEntity } from '../entities/intel-social-video.entity'
import { IntelTopicEntity } from '../entities/intel-topic.entity'
import { IntelEvent, type IntelSocialCollectedEvent } from '../intel.events'
import { socialCollectKey } from '../intel.types'
import { buildSocialCollectPrompt, socialVideosJsonSchema } from './social-collect-prompt'
import {
  type NormalizedSocialVideo,
  normalizeSocialVideos,
  SocialVideosError,
} from './social-normalize'
import { matchExcludedContent } from './social-profile-filter'
import {
  buildProfileSearchTerms,
  pickSearchAngles,
  rotateTerms,
  SOCIAL_EXCLUDE_SEEN_MAX_URLS,
} from './social-search-strategy'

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
    private readonly events: EventEmitter2,
    config: ConfigService<Env, true>,
    private readonly enterpriseProfiles: EnterpriseProfileQueryService,
    @Optional() private readonly trace?: AgentTraceService,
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
      ? await this.topicRepository.findOne({ where: { id: collection.topicId }, withDeleted: true })
      : null
    const profile = await this.enterpriseProfiles.resolveContentOrNull(collection.profileId)
    const strategies = new Set(collection.searchStrategies)
    const rotate = strategies.has(SocialSearchStrategy.ROTATE_ANGLES)
    // 轮换只改变顺序与角度，按批次 id 计算，重试得到相同的提示词
    const keywords = rotate ? rotateTerms(collection.keywords, collection.id) : collection.keywords
    const hashtags = rotate ? rotateTerms(collection.hashtags, collection.id) : collection.hashtags
    const searchAngles = rotate ? pickSearchAngles(collection.id) : []
    const profileTerms =
      profile && strategies.has(SocialSearchStrategy.PROFILE_TERMS)
        ? buildProfileSearchTerms(profile, [...keywords, ...hashtags])
        : []
    const excludedUrls = strategies.has(SocialSearchStrategy.EXCLUDE_SEEN)
      ? await this.recentSeenUrls(collection)
      : []

    // 从批次已记录的内容开始累计：重试时上一次中途写入的内容仍属于本批次
    const savedIds = new Set(collection.videoIds)
    const onPartialItems = async (items: Record<string, unknown>[]): Promise<void> => {
      const rows = await this.savePartial(collection, items, profile?.excludedContent)
      const before = savedIds.size
      this.addCapped(savedIds, rows)
      if (savedIds.size > before) await this.recordProgress(collection.id, [...savedIds])
    }

    const result = await this.agent.collectSocialVideos({
      idempotencyKey: socialCollectKey(collection.id),
      prompt: buildSocialCollectPrompt({
        topicName: topic?.name ?? null,
        keywords,
        hashtags,
        placements: collection.placements,
        market: collection.market,
        language: collection.language,
        maxVideos: this.maxVideos,
        // 用批次创建时间换算相对发布时间，使重试得到相同的提示词
        referenceNow: collection.createdAt,
        profileDigest: profile ? buildEnterpriseProfileDigest(profile) : null,
        profileTerms,
        searchAngles,
        excludedUrls,
      }),
      outputSchema: socialVideosJsonSchema(collection.placements, this.maxVideos),
      timeoutMs: this.timeoutMs,
      onPartialItems,
    })
    const normalized = this.normalize(result.output, collection)
    const videos = this.filterByProfile(normalized.videos, profile?.excludedContent, collection.id)
    const rows = await this.upsert(collection, videos, new Date())
    this.addCapped(savedIds, rows)
    this.logger.log({
      msg: '爆款内容采集完成',
      collectionId: collection.id,
      engine: result.engine,
      received: normalized.received,
      dropped: normalized.problems.length,
      itemCount: savedIds.size,
      strategies: collection.searchStrategies,
      excludedUrlCount: excludedUrls.length,
      profileTermCount: profileTerms.length,
    })
    return this.complete(collection, [...savedIds], { engine: result.engine, error: null })
  }

  /**
   * 采集中途失败（重试耗尽、worker 反复中断）但已边采边写入了内容时，按已写入的内容结束采集，
   * 照常进入校验与总结，失败原因记在批次上；没有内容时返回 null，由调用方标记失败。
   */
  async completeWithPartial(
    collection: IntelCollectionEntity,
    reason: string,
  ): Promise<IntelCollectionEntity | null> {
    if (collection.status !== IntelCollectionStatus.COLLECTING) return null
    if (collection.videoIds.length === 0) return null
    this.logger.warn({
      msg: '爆款内容采集中断，保留已写入的内容',
      collectionId: collection.id,
      itemCount: collection.videoIds.length,
      reason,
    })
    return this.complete(collection, collection.videoIds, {
      error: `采集未正常结束，已保留中途采到的 ${collection.videoIds.length} 条内容：${reason}`,
    })
  }

  /** 条件更新批次（有内容进入校验与总结，否则直接完成），只有推进了状态的这一次发布采集完成事件 */
  private async complete(
    collection: IntelCollectionEntity,
    videoIds: string[],
    extra: { engine?: string; error: string | null },
  ): Promise<IntelCollectionEntity> {
    const newVideoIds = await this.firstCollectedIds(collection.id, videoIds)
    const newItemCount = newVideoIds.length
    const changes: Partial<IntelCollectionEntity> =
      videoIds.length > 0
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
        ...(extra.engine && { engine: extra.engine }),
        itemCount: videoIds.length,
        newItemCount,
        videoIds,
        error: extra.error,
      },
    )
    this.logger.log({
      msg: '爆款内容采集批次结束',
      collectionId: collection.id,
      itemCount: videoIds.length,
      newItemCount,
      applied: Boolean(update.affected),
    })
    // 只有推进了批次状态的这一次执行发布，重复执行的过期任务不再触发自动拆解
    if (update.affected && newVideoIds.length > 0) {
      const event: IntelSocialCollectedEvent = {
        collectionId: collection.id,
        newVideoIds,
        analysisAspects: collection.analysisAspects,
      }
      this.events.emit(IntelEvent.SOCIAL_COLLECTED, event)
    }
    if (update.affected && collection.collector === IntelCollector.AGENT) {
      await this.trace?.feedback(
        { operation: AgentOperation.COLLECT_SOCIAL_VIDEOS, key: socialCollectKey(collection.id) },
        {
          kind: AgentFeedbackKind.OUTPUT,
          eventKey: `output-${collection.id}`,
          metrics: {
            itemCount: videoIds.length,
            newItemCount,
            partial: Number(extra.error !== null),
          },
        },
      )
    }
    return (await this.collectionRepository.findOne({ where: { id: collection.id } })) ?? collection
  }

  /** 按首次采集批次计数而不是用本次插入数：重试时上一次已写入的内容仍属于本批次；保持 videoIds 的顺序 */
  private async firstCollectedIds(collectionId: string, videoIds: string[]): Promise<string[]> {
    if (videoIds.length === 0) return []
    const rows = await this.videoRepository.find({
      where: { id: In(videoIds), firstCollectionId: collectionId },
      select: { id: true },
    })
    const ids = new Set(rows.map(row => row.id))
    return videoIds.filter(id => ids.has(id))
  }

  /** 中途结果与最终结果分批交付，合计可能超过单批上限；超出的内容已写入内容库但不记到本批次 */
  private addCapped(savedIds: Set<string>, rows: readonly IntelSocialVideoEntity[]): void {
    for (const row of rows) {
      if (savedIds.size >= this.maxVideos) return
      savedIds.add(row.id)
    }
  }

  /** 中途写入的内容立即记到采集中的批次上，页面在采集过程中就能看到 */
  private async recordProgress(collectionId: string, videoIds: string[]): Promise<void> {
    const newVideoIds = await this.firstCollectedIds(collectionId, videoIds)
    await this.collectionRepository.update(
      { id: collectionId, status: IntelCollectionStatus.COLLECTING },
      { videoIds, itemCount: videoIds.length, newItemCount: newVideoIds.length },
    )
    this.logger.log({
      msg: '爆款内容边采边存',
      collectionId,
      itemCount: videoIds.length,
      newItemCount: newVideoIds.length,
    })
  }

  /** Agent 中途交出的条目：与最终结果走同样的规范化与画像过滤；整批不合格时只记录日志 */
  private async savePartial(
    collection: IntelCollectionEntity,
    items: Record<string, unknown>[],
    excludedContent: readonly string[] | undefined,
  ): Promise<IntelSocialVideoEntity[]> {
    let videos: NormalizedSocialVideo[]
    try {
      videos = normalizeSocialVideos(
        { videos: items },
        { placements: collection.placements, maxVideos: this.maxVideos },
      ).videos
    } catch (error) {
      if (!(error instanceof SocialVideosError)) throw error
      this.logger.warn({
        msg: '丢弃不合格的中途结果',
        collectionId: collection.id,
        reason: error.message,
      })
      return []
    }
    const kept = this.filterByProfile(videos, excludedContent, collection.id)
    return this.upsert(collection, kept, new Date())
  }

  /**
   * 排除已采内容：同一行业采集配置（未关联配置时为同一市场）在这些版位上、本批次创建之前首次采集到的内容，
   * 按首次采集时间倒序取最近的若干条；只看批次创建之前的数据，重试时得到相同的列表。
   */
  private async recentSeenUrls(collection: IntelCollectionEntity): Promise<string[]> {
    const rows = await this.videoRepository.find({
      where: {
        ...(collection.topicId ? { topicId: collection.topicId } : { market: collection.market }),
        placement: In(collection.placements),
        firstSeenAt: LessThan(collection.createdAt),
      },
      order: { firstSeenAt: 'DESC', id: 'DESC' },
      take: SOCIAL_EXCLUDE_SEEN_MAX_URLS,
    })
    return rows.map(row => row.url)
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

  /** 结合画像采集时丢弃命中“不想要的内容”的内容：提示词已经要求 Agent 不收，这里再做一次确定性兜底 */
  private filterByProfile(
    videos: NormalizedSocialVideo[],
    excludedContent: readonly string[] | undefined,
    collectionId: string,
  ): NormalizedSocialVideo[] {
    if (!excludedContent || excludedContent.length === 0) return videos
    const kept: NormalizedSocialVideo[] = []
    const dropped: { title: string; term: string }[] = []
    for (const video of videos) {
      const term = matchExcludedContent(video, excludedContent)
      if (term) dropped.push({ title: video.title.slice(0, 80), term })
      else kept.push(video)
    }
    if (dropped.length > 0) {
      this.logger.warn({
        msg: '丢弃明显偏离企业画像的爆款内容',
        collectionId,
        dropped: dropped.length,
        examples: dropped.slice(0, 5),
      })
    }
    return kept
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
