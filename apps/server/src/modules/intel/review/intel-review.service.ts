/**
 * @file 采集批次校验服务
 * @description 执行 intel 队列中的 bot 校验任务：只处理状态为 reviewing 且 reviewAttempt 与任务一致的批次；把本批次材料交给 bot 生成评分表并条件保存。热点资讯批次随后把每篇新资料连同评分表提交为入库候选（归属批次所属工作空间，原企业不存在时跳过提交、候选数为 0；由知识库模块评估与审批），记录候选数；爆款内容批次不提交内容本身，而是为批次中每个有内容的版位（按批次的行业采集配置、市场与语言）创建用户画像版本并投递推断任务（画像完成后再提交入库审批），记录画像数。最后把批次标记为 completed。评分表已保存但后续步骤失败时，重试只补做后续步骤。重试耗尽后由处理器调用 markFailed。评分表保存成功后记录 Agent 的校验反馈。
 */
import { Inject, Injectable, Logger, Optional } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Repository } from 'typeorm'
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity'
import {
  AgentFeedbackKind,
  AgentOperation,
  BotReviewStatus,
  IntelCollectionKind,
  IntelCollectionStatus,
  IntelCollector,
  KnowledgeCandidateSource,
  KnowledgeEntryKind,
  KNOWLEDGE_PROFILE_REQUIRED_HINT,
  SCORECARD_DIMENSIONS,
  type Scorecard,
  ScorecardSubject,
} from '@knowframe/shared'
import { AgentTraceService } from '@common/agent-trace/agent-trace.service'
import type { Env } from '@configs/env.config'
import { REVIEWER_PORT, type ReviewerPort } from '@integrations/reviewer/reviewer.port'
import { EnterpriseProfileQueryService } from '@modules/enterprise/profiles/enterprise-profile-query.service'
import {
  KnowledgeCandidateService,
  type SubmitKnowledgeCandidateInput,
  sourceKeyOfIntel,
} from '@modules/knowledge/candidates/knowledge-candidate.service'
import { toErrorMessage } from '@utils/queue-job.util'
import { IntelCollectionEntity } from '../entities/intel-collection.entity'
import { IntelItemEntity } from '../entities/intel-item.entity'
import { IntelSocialVideoEntity } from '../entities/intel-social-video.entity'
import { IntelTopicEntity } from '../entities/intel-topic.entity'
import { toIntelItemView } from '../intel.mapper'
import {
  collectJobId,
  type IntelReviewJobData,
  type IntelReviewJobResult,
  reviewJobId,
  socialCollectKey,
} from '../intel.types'
import { AudiencePersonaService } from '../personas/audience-persona.service'
import { buildIntelReviewMaterial } from './intel-review-material'
import { buildSocialReviewMaterial } from './social-review-material'

export function toCandidateInput(
  item: IntelItemEntity,
  scorecard: Scorecard,
  profileId: string,
  collector: IntelCollector,
): SubmitKnowledgeCandidateInput {
  return {
    source: KnowledgeCandidateSource.INTEL,
    sourceRef: item.id,
    sourceKey: sourceKeyOfIntel(item.contentHash),
    kind: KnowledgeEntryKind.SOURCE,
    title: item.title,
    content: item.content,
    sourceUrl: item.sourceUrl,
    category: item.sourceType,
    profileId,
    metadata: {
      provenance: toIntelItemView(item).provenance,
      contentHash: item.contentHash,
      collectionId: item.collectionId,
      collector,
    },
    scorecard,
  }
}

@Injectable()
export class IntelReviewService {
  private readonly logger = new Logger(IntelReviewService.name)
  private readonly timeoutMs: number

  constructor(
    @InjectRepository(IntelCollectionEntity)
    private readonly collectionRepository: Repository<IntelCollectionEntity>,
    @InjectRepository(IntelItemEntity)
    private readonly intelRepository: Repository<IntelItemEntity>,
    @Inject(REVIEWER_PORT) private readonly reviewer: ReviewerPort,
    private readonly candidates: KnowledgeCandidateService,
    config: ConfigService<Env, true>,
    @InjectRepository(IntelSocialVideoEntity)
    private readonly videoRepository: Repository<IntelSocialVideoEntity>,
    @InjectRepository(IntelTopicEntity)
    private readonly topicRepository: Repository<IntelTopicEntity>,
    private readonly personas: AudiencePersonaService,
    private readonly enterpriseProfiles: EnterpriseProfileQueryService,
    @Optional() private readonly trace?: AgentTraceService,
  ) {
    this.timeoutMs = config.get('RAKAZO_REVIEW_TIMEOUT_MS', { infer: true })
  }

  async review(data: IntelReviewJobData): Promise<IntelReviewJobResult> {
    const skip: IntelReviewJobResult = {
      collectionId: data.collectionId,
      candidateCount: 0,
      skipped: true,
    }
    const collection = await this.collectionRepository.findOne({ where: { id: data.collectionId } })
    if (
      collection?.status !== IntelCollectionStatus.REVIEWING ||
      collection.reviewAttempt !== data.attempt
    ) {
      this.logger.warn({
        msg: '跳过过期的采集校验任务',
        collectionId: data.collectionId,
        attempt: data.attempt,
        currentAttempt: collection?.reviewAttempt,
        currentStatus: collection?.status,
      })
      return skip
    }
    if (collection.kind === IntelCollectionKind.SOCIAL) {
      return this.reviewSocial(collection, data.attempt, skip)
    }

    const items = await this.intelRepository.find({
      where: { collectionId: collection.id },
      order: { createdAt: 'ASC', id: 'ASC' },
    })
    const scorecard = await this.ensureScorecard(collection, data.attempt, {
      subject: ScorecardSubject.INTEL_COLLECTION,
      material: () => buildIntelReviewMaterial(collection, items),
    })
    if (!scorecard) return skip

    const profileId = await this.enterpriseProfiles.resolveKnowledgeOwner(collection.profileId)
    let candidateIds = new Map<string, string>()
    let created = 0
    if (profileId) {
      const submitted = await this.candidates.submit(
        items.map(item => toCandidateInput(item, scorecard, profileId, collection.collector)),
      )
      candidateIds = submitted.candidateIds
      created = submitted.created
    } else {
      // 没有企业画像时内容无处归属：批次照常完成，候选数为 0，界面提示先创建企业画像
      this.logger.warn({
        msg: '没有企业画像，跳过入库提交',
        collectionId: collection.id,
        itemCount: items.length,
        reason: KNOWLEDGE_PROFILE_REQUIRED_HINT,
      })
    }
    const candidateCount = items.filter(item =>
      candidateIds.has(sourceKeyOfIntel(item.contentHash)),
    ).length
    const update = await this.collectionRepository.update(
      {
        id: collection.id,
        status: IntelCollectionStatus.REVIEWING,
        reviewAttempt: data.attempt,
        reviewStatus: BotReviewStatus.COMPLETED,
      },
      { status: IntelCollectionStatus.COMPLETED, candidateCount, error: null },
    )
    this.logger.log({
      msg: '采集批次校验完成并已提交入库审批',
      collectionId: collection.id,
      attempt: data.attempt,
      verdict: scorecard.verdict,
      score: scorecard.score,
      candidateCount,
      created,
      profileId,
      applied: Boolean(update.affected),
    })
    return { collectionId: collection.id, candidateCount, skipped: !update.affected }
  }

  /** 爆款内容批次：评分表保存后为每个有内容的版位创建画像并投递推断，不提交内容本身 */
  private async reviewSocial(
    collection: IntelCollectionEntity,
    attempt: number,
    skip: IntelReviewJobResult,
  ): Promise<IntelReviewJobResult> {
    const [found, topic] = await Promise.all([
      this.videoRepository.find({ where: { id: In(collection.videoIds) } }),
      collection.topicId
        ? this.topicRepository.findOne({ where: { id: collection.topicId }, withDeleted: true })
        : Promise.resolve(null),
    ])
    const byId = new Map(found.map(video => [video.id, video]))
    const videos = collection.videoIds.flatMap(id => byId.get(id) ?? [])
    const scorecard = await this.ensureScorecard(collection, attempt, {
      subject: ScorecardSubject.INTEL_SOCIAL,
      material: () => buildSocialReviewMaterial(collection, videos, topic?.name ?? null),
    })
    if (!scorecard) return skip

    const personas = await this.personas.createForCollection(
      collection.id,
      videos.map(video => ({
        topicId: collection.topicId,
        placement: video.placement,
        market: collection.market,
        language: collection.language,
      })),
    )
    const update = await this.collectionRepository.update(
      {
        id: collection.id,
        status: IntelCollectionStatus.REVIEWING,
        reviewAttempt: attempt,
        reviewStatus: BotReviewStatus.COMPLETED,
      },
      { status: IntelCollectionStatus.COMPLETED, personaCount: personas.length, error: null },
    )
    this.logger.log({
      msg: '爆款内容批次校验完成并已投递用户画像生成',
      collectionId: collection.id,
      attempt,
      verdict: scorecard.verdict,
      score: scorecard.score,
      videoCount: videos.length,
      personaCount: personas.length,
      applied: Boolean(update.affected),
    })
    return {
      collectionId: collection.id,
      candidateCount: collection.candidateCount,
      skipped: !update.affected,
    }
  }

  /** 评分表尚未保存时记录为校验失败；评分表已保存、只是后续步骤失败时保留评分表，只在批次上记录错误 */
  async markFailed(data: IntelReviewJobData, error: unknown): Promise<void> {
    const message = toErrorMessage(error)
    this.logger.error({
      msg: '采集批次校验失败',
      collectionId: data.collectionId,
      attempt: data.attempt,
      reason: message,
    })
    const current = {
      id: data.collectionId,
      status: IntelCollectionStatus.REVIEWING,
      reviewAttempt: data.attempt,
    }
    await this.collectionRepository.update(
      { ...current, reviewStatus: In([BotReviewStatus.PENDING, BotReviewStatus.RUNNING]) },
      {
        status: IntelCollectionStatus.COMPLETED,
        reviewStatus: BotReviewStatus.FAILED,
        reviewError: message,
        reviewUpdatedAt: new Date(),
      },
    )
    const collection = await this.collectionRepository.findOne({ where: { id: data.collectionId } })
    const step =
      collection?.kind === IntelCollectionKind.SOCIAL ? '生成用户画像失败' : '提交入库审批失败'
    await this.collectionRepository.update(
      { ...current, reviewStatus: BotReviewStatus.COMPLETED },
      { status: IntelCollectionStatus.COMPLETED, error: `${step}：${message}` },
    )
  }

  /** 返回本轮的评分表；评分表已保存时直接复用，返回 null 表示本轮已过期 */
  private async ensureScorecard(
    collection: IntelCollectionEntity,
    attempt: number,
    request: { subject: ScorecardSubject; material: () => string },
  ): Promise<Scorecard | null> {
    if (collection.reviewStatus === BotReviewStatus.COMPLETED) return collection.reviewScorecard
    if (collection.reviewStatus === BotReviewStatus.FAILED) return null

    const current = {
      id: collection.id,
      status: IntelCollectionStatus.REVIEWING,
      reviewAttempt: attempt,
    }
    await this.collectionRepository.update(
      { ...current, reviewStatus: BotReviewStatus.PENDING },
      { reviewStatus: BotReviewStatus.RUNNING, reviewUpdatedAt: new Date() },
    )
    const { subject } = request
    const result = await this.reviewer.review({
      idempotencyKey: reviewJobId(collection.id, attempt),
      subject,
      material: request.material(),
      dimensions: SCORECARD_DIMENSIONS[subject],
      timeoutMs: this.timeoutMs,
    })
    const saved = await this.collectionRepository.update(
      { ...current, reviewStatus: BotReviewStatus.RUNNING },
      {
        reviewStatus: BotReviewStatus.COMPLETED,
        // jsonb 列的嵌套类型无法满足 TypeORM 的深层 Partial 类型
        reviewScorecard: result.scorecard as QueryDeepPartialEntity<Scorecard>,
        reviewError: null,
        reviewUpdatedAt: new Date(),
      },
    )
    this.logger.log({
      msg: 'bot 校验完成',
      collectionId: collection.id,
      attempt,
      reviewer: result.scorecard.reviewer.id,
      durationMs: result.durationMs,
      applied: Boolean(saved.affected),
    })
    if (!saved.affected) return null
    if (collection.collector === IntelCollector.AGENT) {
      await this.trace?.feedback(
        collection.kind === IntelCollectionKind.SOCIAL
          ? {
              operation: AgentOperation.COLLECT_SOCIAL_VIDEOS,
              key: socialCollectKey(collection.id),
            }
          : { operation: AgentOperation.COLLECT_INTEL, key: collectJobId(collection) },
        {
          kind: AgentFeedbackKind.REVIEW,
          eventKey: reviewJobId(collection.id, attempt),
          revision: attempt,
          score: result.scorecard.score,
        },
      )
    }
    return result.scorecard
  }
}
