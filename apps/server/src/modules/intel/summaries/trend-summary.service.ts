/**
 * @file 爆款规律总结服务
 * @description 执行 intel 队列中的爆款规律总结任务：爆款内容批次采集到内容后（不等 bot 校验）按 <批次 id>-summary-<summaryAttempt> 投递。任务只处理 summaryAttempt 与任务一致且生成中的批次：取批次中的全部内容（播放量高的在前）交给 Agent 总结（幂等键同 jobId），规范化并写入服务端统计的高频内容标签后条件保存为 completed，再提交为入库候选（归属批次所属工作空间，原企业不存在时跳过提交；来源 intel-social-summary，条目类型 trend，幂等键 intel-social-summary:<批次 id>-<summaryAttempt>，元数据带行业、版位、市场、语言与采集时间），记录候选 id 并累加批次的候选数；已完成但尚未提交候选时重试只补做提交。重试耗尽后由处理器调用 markFailed。
 */
import { InjectQueue } from '@nestjs/bullmq'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { type Queue, UnrecoverableError } from 'bullmq'
import { In, IsNull, Repository } from 'typeorm'
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity'
import {
  KnowledgeCandidateSource,
  KnowledgeEntryKind,
  KNOWLEDGE_PROFILE_REQUIRED_HINT,
  type SocialTrendSummary,
  TrendSummaryStatus,
} from '@knowframe/shared'
import { workspaceJob } from '@common/workspace/workspace-job'
import type { Env } from '@configs/env.config'
import { JobName, QueueName } from '@enums/queue.enum'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import { EnterpriseProfileQueryService } from '@modules/enterprise/profiles/enterprise-profile-query.service'
import { KnowledgeCandidateService } from '@modules/knowledge/candidates/knowledge-candidate.service'
import { toErrorMessage } from '@utils/queue-job.util'
import { IntelCollectionEntity } from '../entities/intel-collection.entity'
import { IntelSocialVideoEntity } from '../entities/intel-social-video.entity'
import { IntelTopicEntity } from '../entities/intel-topic.entity'
import { type IntelSummaryJobData, type IntelSummaryJobResult, summaryJobId } from '../intel.types'
import { selectPersonaVideos } from '../personas/audience-persona-prompt'
import { buildTrendKnowledgeContent, trendTitle } from './trend-knowledge'
import {
  buildTrendSummaryPrompt,
  countTopContentTags,
  trendSummaryJsonSchema,
} from './trend-summary-prompt'
import { normalizeTrendSummary, TrendSummaryError } from './trend-summary-normalize'

/** 每轮总结只提交一次入库审批 */
export const sourceKeyOfTrendSummary = (collectionId: string, attempt: number): string =>
  `intel-social-summary:${collectionId}-${attempt}`

export const TREND_KNOWLEDGE_CATEGORY = 'trend'

@Injectable()
export class TrendSummaryService {
  private readonly logger = new Logger(TrendSummaryService.name)
  private readonly timeoutMs: number

  constructor(
    @InjectRepository(IntelCollectionEntity)
    private readonly collectionRepository: Repository<IntelCollectionEntity>,
    @InjectRepository(IntelSocialVideoEntity)
    private readonly videoRepository: Repository<IntelSocialVideoEntity>,
    @InjectRepository(IntelTopicEntity)
    private readonly topicRepository: Repository<IntelTopicEntity>,
    @InjectQueue(QueueName.INTEL)
    private readonly intelQueue: Queue<IntelSummaryJobData>,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    private readonly candidates: KnowledgeCandidateService,
    config: ConfigService<Env, true>,
    private readonly enterpriseProfiles: EnterpriseProfileQueryService,
  ) {
    this.timeoutMs = config.get('INTEL_SUMMARY_TIMEOUT_MS', { infer: true })
  }

  /** 按 jobId 去重，重复投递同一轮总结不会重复执行 */
  async enqueue(collectionId: string, attempt: number): Promise<void> {
    await this.intelQueue.add(JobName.INTEL_SUMMARY, workspaceJob({ collectionId, attempt }), {
      jobId: summaryJobId(collectionId, attempt),
    })
  }

  async run(data: IntelSummaryJobData): Promise<IntelSummaryJobResult> {
    const collection = await this.collectionRepository.findOne({ where: { id: data.collectionId } })
    const current = collection?.summaryAttempt === data.attempt ? collection : null
    if (
      current?.summaryStatus === TrendSummaryStatus.COMPLETED &&
      current.summaryCandidateId === null
    ) {
      return this.submitCandidate(current)
    }
    if (current?.summaryStatus !== TrendSummaryStatus.GENERATING) {
      this.logger.warn({
        msg: '跳过过期或不在生成中的爆款规律总结',
        collectionId: data.collectionId,
        attempt: data.attempt,
        currentAttempt: collection?.summaryAttempt,
        status: collection?.summaryStatus,
      })
      return {
        collectionId: data.collectionId,
        candidateId: collection?.summaryCandidateId ?? null,
        skipped: true,
      }
    }

    const videos = selectPersonaVideos(
      current.videoIds.length > 0
        ? await this.videoRepository.find({ where: { id: In(current.videoIds) } })
        : [],
      current.videoIds.length,
    )
    if (videos.length === 0) throw new UnrecoverableError('采集批次没有可总结的爆款内容')
    const topic = current.topicId
      ? await this.topicRepository.findOne({ where: { id: current.topicId }, withDeleted: true })
      : null
    const urls = videos.map(video => video.url)

    const result = await this.agent.summarizeSocialTrends({
      idempotencyKey: summaryJobId(current.id, data.attempt),
      prompt: buildTrendSummaryPrompt({
        topic,
        placements: current.placements,
        market: current.market,
        language: current.language,
        videos,
      }),
      outputSchema: trendSummaryJsonSchema(urls, current.placements),
      timeoutMs: this.timeoutMs,
    })
    const summary = this.normalize(result.output, {
      allowedUrls: urls,
      placements: current.placements,
      topContentTags: countTopContentTags(videos),
      collectionId: current.id,
    })
    const update = await this.collectionRepository.update(
      {
        id: current.id,
        summaryStatus: TrendSummaryStatus.GENERATING,
        summaryAttempt: data.attempt,
      },
      {
        summaryStatus: TrendSummaryStatus.COMPLETED,
        // jsonb 列的嵌套类型无法满足 TypeORM 的深层 Partial 类型
        trendSummary: summary as QueryDeepPartialEntity<SocialTrendSummary>,
        summaryError: null,
        summaryCandidateId: null,
      },
    )
    this.logger.log({
      msg: '爆款规律总结完成',
      collectionId: current.id,
      attempt: data.attempt,
      engine: result.engine,
      videoCount: videos.length,
      confidence: summary.confidence,
      applied: Boolean(update.affected),
    })
    if (!update.affected) return { collectionId: current.id, candidateId: null, skipped: true }
    const saved = await this.collectionRepository.findOne({ where: { id: current.id } })
    if (!saved) return { collectionId: current.id, candidateId: null, skipped: true }
    return this.submitCandidate(saved)
  }

  /** 只标记仍在生成当前这一轮的批次 */
  async markFailed(data: IntelSummaryJobData, error: unknown): Promise<void> {
    const message = toErrorMessage(error)
    this.logger.error({
      msg: '爆款规律总结失败',
      collectionId: data.collectionId,
      attempt: data.attempt,
      reason: message,
    })
    await this.collectionRepository.update(
      {
        id: data.collectionId,
        summaryStatus: TrendSummaryStatus.GENERATING,
        summaryAttempt: data.attempt,
      },
      { summaryStatus: TrendSummaryStatus.FAILED, summaryError: message },
    )
  }

  private normalize(
    output: Record<string, unknown>,
    scope: Parameters<typeof normalizeTrendSummary>[1] & { collectionId: string },
  ): SocialTrendSummary {
    try {
      return normalizeTrendSummary(output, scope)
    } catch (error) {
      // 同样的内容与要求重试大概率得到同样不可用的总结
      if (error instanceof TrendSummaryError) {
        this.logger.warn({
          msg: '爆款规律总结不可用',
          collectionId: scope.collectionId,
          reason: error.message,
        })
        throw new UnrecoverableError(error.message)
      }
      throw error
    }
  }

  /** 提交入库审批；已记录候选 id 时不再累加批次的候选数 */
  private async submitCandidate(collection: IntelCollectionEntity): Promise<IntelSummaryJobResult> {
    const summary = collection.trendSummary
    if (!summary) throw new UnrecoverableError(`爆款规律总结缺少内容：${collection.id}`)
    const topic = collection.topicId
      ? await this.topicRepository.findOne({
          where: { id: collection.topicId },
          select: { id: true, name: true },
          withDeleted: true,
        })
      : null
    const profileId = await this.enterpriseProfiles.resolveKnowledgeOwner(collection.profileId)
    if (!profileId) {
      this.logger.warn({
        msg: '没有企业画像，跳过爆款规律总结入库提交',
        collectionId: collection.id,
        reason: KNOWLEDGE_PROFILE_REQUIRED_HINT,
      })
      return { collectionId: collection.id, candidateId: null, skipped: false }
    }
    const topicName = topic?.name ?? null
    const attempt = collection.summaryAttempt
    const sourceKey = sourceKeyOfTrendSummary(collection.id, attempt)
    const knowledge = {
      topicName,
      placements: collection.placements,
      market: collection.market,
      language: collection.language,
      collectedAt: collection.createdAt,
    }
    const submitted = await this.candidates.submit([
      {
        source: KnowledgeCandidateSource.INTEL_SOCIAL_SUMMARY,
        sourceRef: collection.id,
        sourceKey,
        kind: KnowledgeEntryKind.TREND,
        title: trendTitle(knowledge),
        content: buildTrendKnowledgeContent({
          ...knowledge,
          videoCount: collection.videoIds.length,
          summary,
        }),
        sourceUrl: null,
        category: TREND_KNOWLEDGE_CATEGORY,
        profileId,
        metadata: {
          topicId: collection.topicId,
          topicName,
          placements: collection.placements,
          market: collection.market,
          language: collection.language,
          collectionId: collection.id,
          summaryAttempt: attempt,
          collectedAt: collection.createdAt.toISOString(),
          confidence: summary.confidence,
          hashtagSuggestions: summary.hashtagSuggestions,
          evidence: summary.evidence,
          inferred: true,
        },
        scorecard: collection.reviewScorecard,
      },
    ])
    const candidateId = submitted.candidateIds.get(sourceKey) ?? null
    if (candidateId) {
      const update = await this.collectionRepository.update(
        { id: collection.id, summaryAttempt: attempt, summaryCandidateId: IsNull() },
        { summaryCandidateId: candidateId },
      )
      if (update.affected) {
        await this.collectionRepository.increment({ id: collection.id }, 'candidateCount', 1)
      }
    }
    this.logger.log({
      msg: '爆款规律总结已提交入库审批',
      collectionId: collection.id,
      attempt,
      candidateId,
      created: submitted.created,
    })
    return { collectionId: collection.id, candidateId, skipped: false }
  }
}
