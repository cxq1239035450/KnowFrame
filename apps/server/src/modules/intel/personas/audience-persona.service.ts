/**
 * @file 用户画像服务
 * @description 分版位用户画像的生成、查询与重新生成。画像按行业采集配置 × 版位 × 市场 × 语言分版本保存：爆款内容批次校验通过后为批次中每个有内容的版位创建一个版本（同一批次重复执行复用已创建的版本），手动重新生成创建新版本；创建后按 <画像 id>-persona 投递推断任务。推断任务只处理 generating 的画像：取该槽位（配置为空时不限配置，语言为空时不限语言）下播放量高的内容交给 Agent 推断（幂等键同 jobId），规范化后条件保存为 completed，再提交为入库候选（归属来源批次所属工作空间，原企业不存在时跳过提交；来源 audience-persona，条目类型 persona，元数据带槽位键 slotKey、版位、市场、语言与版本，知识库按槽位追加版本），记录候选 id 并累加批次的候选数；已完成但尚未提交候选时重试只补做提交。重试耗尽后由处理器调用 markFailed。
 */
import { InjectQueue } from '@nestjs/bullmq'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { type Queue, UnrecoverableError } from 'bullmq'
import { type FindOptionsWhere, IsNull, Repository } from 'typeorm'
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity'
import {
  type AudiencePersona,
  type AudiencePersonaListQuery,
  type AudiencePersonaProfile,
  AudiencePersonaStatus,
  type CreateAudiencePersonaRequest,
  KnowledgeCandidateSource,
  KnowledgeEntryKind,
  KNOWLEDGE_PROFILE_REQUIRED_HINT,
  type PageResult,
  SOCIAL_PLACEMENT_PLATFORM,
} from '@knowframe/shared'
import { workspaceJob } from '@common/workspace/workspace-job'
import type { Env } from '@configs/env.config'
import { JobName, QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import { EnterpriseProfileQueryService } from '@modules/enterprise/profiles/enterprise-profile-query.service'
import { KnowledgeCandidateService } from '@modules/knowledge/candidates/knowledge-candidate.service'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { toErrorMessage } from '@utils/queue-job.util'
import { IntelAudiencePersonaEntity } from '../entities/intel-audience-persona.entity'
import { IntelCollectionEntity } from '../entities/intel-collection.entity'
import { IntelSocialVideoEntity } from '../entities/intel-social-video.entity'
import { IntelTopicEntity } from '../entities/intel-topic.entity'
import { toAudiencePersonaView } from '../intel.mapper'
import { type IntelPersonaJobData, type IntelPersonaJobResult, personaJobId } from '../intel.types'
import { loadTopicNames, topicNameOf } from '../topics/topic-names'
import { normalizePersonaProfile, PersonaProfileError } from './audience-persona-normalize'
import {
  audiencePersonaJsonSchema,
  buildAudiencePersonaPrompt,
  selectPersonaVideos,
} from './audience-persona-prompt'
import {
  ANY_LANGUAGE_KEY,
  buildPersonaKnowledgeContent,
  GENERAL_TOPIC_KEY,
  type PersonaSlot,
  personaSlotKey,
  personaTitle,
} from './persona-knowledge'

/** 每个画像版本只提交一次入库审批 */
export const sourceKeyOfPersona = (personaId: string): string => `audience-persona:${personaId}`

export const PERSONA_KNOWLEDGE_CATEGORY = 'persona'

/** 并发创建同一槽位的画像时版本号可能冲突，重新取版本号的次数 */
const VERSION_RETRIES = 3

/** 槽位在画像表中的唯一键列 */
function slotWhere(slot: PersonaSlot): FindOptionsWhere<IntelAudiencePersonaEntity> {
  return {
    placement: slot.placement,
    market: slot.market,
    topicKey: slot.topicId ?? GENERAL_TOPIC_KEY,
    languageKey: slot.language ?? ANY_LANGUAGE_KEY,
  }
}

/** 槽位依据的内容：配置为空时不限配置，语言为空时不限语言 */
function videoWhere(slot: PersonaSlot): FindOptionsWhere<IntelSocialVideoEntity> {
  return {
    placement: slot.placement,
    market: slot.market,
    ...(slot.topicId && { topicId: slot.topicId }),
    ...(slot.language && { language: slot.language }),
  }
}

@Injectable()
export class AudiencePersonaService {
  private readonly logger = new Logger(AudiencePersonaService.name)
  private readonly maxVideos: number
  private readonly timeoutMs: number

  constructor(
    @InjectRepository(IntelAudiencePersonaEntity)
    private readonly personaRepository: Repository<IntelAudiencePersonaEntity>,
    @InjectRepository(IntelTopicEntity)
    private readonly topicRepository: Repository<IntelTopicEntity>,
    @InjectRepository(IntelSocialVideoEntity)
    private readonly videoRepository: Repository<IntelSocialVideoEntity>,
    @InjectRepository(IntelCollectionEntity)
    private readonly collectionRepository: Repository<IntelCollectionEntity>,
    @InjectQueue(QueueName.INTEL)
    private readonly intelQueue: Queue<IntelPersonaJobData>,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    private readonly candidates: KnowledgeCandidateService,
    config: ConfigService<Env, true>,
    private readonly enterpriseProfiles: EnterpriseProfileQueryService,
  ) {
    this.maxVideos = config.get('INTEL_PERSONA_MAX_VIDEOS', { infer: true })
    this.timeoutMs = config.get('INTEL_PERSONA_TIMEOUT_MS', { infer: true })
  }

  /**
   * 为爆款内容批次的每个槽位创建画像版本并投递推断任务；同一批次重复执行复用已创建的版本，
   * 已投递的任务按 jobId 去重。返回本批次的画像。
   */
  async createForCollection(
    collectionId: string,
    slots: readonly PersonaSlot[],
  ): Promise<IntelAudiencePersonaEntity[]> {
    const unique = [...new Map(slots.map(slot => [personaSlotKey(slot), slot])).values()]
    const personas: IntelAudiencePersonaEntity[] = []
    for (const slot of unique) {
      const existing = await this.personaRepository.findOne({
        where: { collectionId, placement: slot.placement },
      })
      personas.push(existing ?? (await this.insertVersion(slot, collectionId)))
    }
    for (const persona of personas) {
      if (persona.status === AudiencePersonaStatus.GENERATING) await this.enqueue(persona.id)
    }
    return personas
  }

  /** 手动重新生成：配置不存在返回 404；没有已采集的内容或已有版本在推断中返回 409 */
  async regenerate(request: CreateAudiencePersonaRequest): Promise<AudiencePersona> {
    if (
      request.topicId &&
      !(await this.topicRepository.exists({ where: { id: request.topicId } }))
    ) {
      throw BusinessException.notFound('行业采集配置', request.topicId)
    }
    const slot: PersonaSlot = {
      topicId: request.topicId,
      placement: request.placement,
      market: request.market,
      language: request.language,
    }
    const videoCount = await this.videoRepository.count({ where: videoWhere(slot) })
    if (videoCount === 0) {
      throw BusinessException.invalidState('该版位在所选范围内还没有采集到爆款内容，无法生成画像')
    }
    const generating = await this.personaRepository.count({
      where: { ...slotWhere(slot), status: AudiencePersonaStatus.GENERATING },
    })
    if (generating > 0) throw BusinessException.invalidState('该画像正在生成中，请稍后再试')

    const persona = await this.insertVersion(slot, null)
    try {
      await this.enqueue(persona.id)
    } catch (error) {
      await this.personaRepository.update(
        { id: persona.id, status: AudiencePersonaStatus.GENERATING },
        {
          status: AudiencePersonaStatus.FAILED,
          error: toErrorMessage(error, '下发画像生成失败：'),
        },
      )
      throw error
    }
    this.logger.log({ msg: '已提交重新生成用户画像', personaId: persona.id, ...slot })
    return this.get(persona.id)
  }

  async run(data: IntelPersonaJobData): Promise<IntelPersonaJobResult> {
    const persona = await this.personaRepository.findOne({ where: { id: data.personaId } })
    if (persona?.status === AudiencePersonaStatus.COMPLETED && persona.candidateId === null) {
      return this.submitCandidate(persona)
    }
    if (persona?.status !== AudiencePersonaStatus.GENERATING) {
      this.logger.warn({
        msg: '跳过不在推断中的用户画像',
        personaId: data.personaId,
        status: persona?.status,
      })
      return { personaId: data.personaId, candidateId: persona?.candidateId ?? null, skipped: true }
    }

    const topic = persona.topicId
      ? await this.topicRepository.findOne({ where: { id: persona.topicId }, withDeleted: true })
      : null
    if (persona.topicId && !topic) {
      throw new UnrecoverableError(`行业采集配置不存在：${persona.topicId}`)
    }
    const videos = selectPersonaVideos(
      await this.videoRepository.find({ where: videoWhere(persona) }),
      this.maxVideos,
    )
    if (videos.length === 0) throw new UnrecoverableError('没有可作为依据的爆款内容')
    const urls = videos.map(video => video.url)

    const result = await this.agent.inferAudiencePersona({
      idempotencyKey: personaJobId(persona.id),
      prompt: buildAudiencePersonaPrompt({
        topic,
        placement: persona.placement,
        market: persona.market,
        language: persona.language,
        videos,
      }),
      outputSchema: audiencePersonaJsonSchema(urls),
      timeoutMs: this.timeoutMs,
    })
    const profile = this.normalize(result.output, urls, persona.id)
    const update = await this.personaRepository.update(
      { id: persona.id, status: AudiencePersonaStatus.GENERATING },
      {
        status: AudiencePersonaStatus.COMPLETED,
        // jsonb 列的嵌套类型无法满足 TypeORM 的深层 Partial 类型
        profile: profile as QueryDeepPartialEntity<AudiencePersonaProfile>,
        engine: result.engine,
        videoCount: videos.length,
        error: null,
      },
    )
    this.logger.log({
      msg: '用户画像推断完成',
      personaId: persona.id,
      topicId: persona.topicId,
      placement: persona.placement,
      market: persona.market,
      engine: result.engine,
      videoCount: videos.length,
      confidence: profile.confidence,
      applied: Boolean(update.affected),
    })
    if (!update.affected) {
      return { personaId: persona.id, candidateId: null, skipped: true }
    }
    const saved = await this.personaRepository.findOne({ where: { id: persona.id } })
    if (!saved) return { personaId: persona.id, candidateId: null, skipped: true }
    return this.submitCandidate(saved)
  }

  /** 只标记仍在推断中的画像 */
  async markFailed(data: IntelPersonaJobData, error: unknown): Promise<void> {
    const message = toErrorMessage(error)
    this.logger.error({ msg: '用户画像推断失败', personaId: data.personaId, reason: message })
    await this.personaRepository.update(
      { id: data.personaId, status: AudiencePersonaStatus.GENERATING },
      { status: AudiencePersonaStatus.FAILED, error: message },
    )
  }

  /** 默认只返回每个槽位的最新版本，按更新时间倒序 */
  async list(query: AudiencePersonaListQuery): Promise<PageResult<AudiencePersona>> {
    const where: FindOptionsWhere<IntelAudiencePersonaEntity> = {
      ...(query.topicId && { topicId: query.topicId }),
      ...(query.placement && { placement: query.placement }),
      ...(query.platform && { platform: query.platform }),
      ...(query.market && { market: query.market }),
      ...(query.language && { language: query.language }),
    }
    let personas: IntelAudiencePersonaEntity[]
    let total: number
    if (query.latest) {
      // 画像数 = 配置数 × 版位数 × 市场与语言组合 × 版本数，量级很小，在内存中取最新版本
      const all = await this.personaRepository.find({ where, order: { version: 'DESC' } })
      const bySlot = new Map<string, IntelAudiencePersonaEntity>()
      for (const persona of all) {
        const key = personaSlotKey(persona)
        if (!bySlot.has(key)) bySlot.set(key, persona)
      }
      const latest = [...bySlot.values()]
      latest.sort(
        (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || b.id.localeCompare(a.id),
      )
      const { skip, take } = toSkipTake(query)
      personas = latest.slice(skip, skip + take)
      total = latest.length
    } else {
      ;[personas, total] = await this.personaRepository.findAndCount({
        where,
        order: { createdAt: 'DESC', id: 'DESC' },
        ...toSkipTake(query),
      })
    }
    const names = await loadTopicNames(
      this.topicRepository,
      personas.map(persona => persona.topicId),
    )
    return toPageResult(
      personas.map(persona => toAudiencePersonaView(persona, topicNameOf(names, persona.topicId))),
      total,
      query,
    )
  }

  async get(id: string): Promise<AudiencePersona> {
    const persona = await this.personaRepository.findOne({ where: { id } })
    if (!persona) throw BusinessException.notFound('用户画像', id)
    const names = await loadTopicNames(this.topicRepository, [persona.topicId])
    return toAudiencePersonaView(persona, topicNameOf(names, persona.topicId))
  }

  private async enqueue(personaId: string): Promise<void> {
    await this.intelQueue.add(JobName.INTEL_PERSONA, workspaceJob({ personaId }), {
      jobId: personaJobId(personaId),
    })
  }

  /** 新建下一个版本；版本号冲突（并发创建）时重新取版本号，同一批次已创建时直接复用 */
  private async insertVersion(
    slot: PersonaSlot,
    collectionId: string | null,
  ): Promise<IntelAudiencePersonaEntity> {
    const keys = slotWhere(slot)
    for (let attempt = 0; attempt < VERSION_RETRIES; attempt += 1) {
      const [latest] = await this.personaRepository.find({
        where: keys,
        order: { version: 'DESC' },
        take: 1,
      })
      const version = (latest?.version ?? 0) + 1
      const result = await this.personaRepository
        .createQueryBuilder()
        .insert()
        .into(IntelAudiencePersonaEntity)
        .values({
          topicId: slot.topicId,
          topicKey: slot.topicId ?? GENERAL_TOPIC_KEY,
          placement: slot.placement,
          platform: SOCIAL_PLACEMENT_PLATFORM[slot.placement],
          market: slot.market,
          language: slot.language,
          languageKey: slot.language ?? ANY_LANGUAGE_KEY,
          version,
          status: AudiencePersonaStatus.GENERATING,
          profile: null,
          error: null,
          engine: null,
          collectionId,
          videoCount: 0,
          candidateId: null,
        })
        .orIgnore()
        .returning(['id'])
        .execute()
      const insertedId = (result.raw as Array<{ id: string }>)[0]?.id
      const persona = insertedId
        ? await this.personaRepository.findOne({ where: { id: insertedId } })
        : collectionId
          ? await this.personaRepository.findOne({
              where: { collectionId, placement: slot.placement },
            })
          : null
      if (persona) return persona
    }
    throw BusinessException.invalidState('用户画像版本冲突，请稍后重试')
  }

  private normalize(
    output: Record<string, unknown>,
    urls: readonly string[],
    personaId: string,
  ): AudiencePersonaProfile {
    try {
      return normalizePersonaProfile(output, urls)
    } catch (error) {
      // 同样的内容与要求重试大概率得到同样不可用的画像
      if (error instanceof PersonaProfileError) {
        this.logger.warn({ msg: '用户画像不可用', personaId, reason: error.message })
        throw new UnrecoverableError(error.message)
      }
      throw error
    }
  }

  /** 提交入库审批；已记录候选 id 时不再累加批次的候选数 */
  private async submitCandidate(
    persona: IntelAudiencePersonaEntity,
  ): Promise<IntelPersonaJobResult> {
    const profile = persona.profile
    if (!profile) throw new UnrecoverableError(`用户画像缺少内容：${persona.id}`)
    const [names, collection] = await Promise.all([
      loadTopicNames(this.topicRepository, [persona.topicId], { markDeleted: false }),
      persona.collectionId
        ? this.collectionRepository.findOne({ where: { id: persona.collectionId } })
        : Promise.resolve(null),
    ])
    const profileId = await this.enterpriseProfiles.resolveKnowledgeOwner(
      collection?.profileId ?? null,
    )
    if (!profileId) {
      this.logger.warn({
        msg: '没有企业画像，跳过用户画像入库提交',
        personaId: persona.id,
        reason: KNOWLEDGE_PROFILE_REQUIRED_HINT,
      })
      return { personaId: persona.id, candidateId: null, skipped: false }
    }
    const topicName = topicNameOf(names, persona.topicId)
    const sourceKey = sourceKeyOfPersona(persona.id)
    const knowledge = {
      topicId: persona.topicId,
      topicName,
      placement: persona.placement,
      market: persona.market,
      language: persona.language,
      version: persona.version,
    }
    const submitted = await this.candidates.submit([
      {
        source: KnowledgeCandidateSource.AUDIENCE_PERSONA,
        sourceRef: persona.id,
        sourceKey,
        kind: KnowledgeEntryKind.PERSONA,
        title: personaTitle(knowledge),
        content: buildPersonaKnowledgeContent({
          ...knowledge,
          videoCount: persona.videoCount,
          profile,
        }),
        sourceUrl: null,
        category: PERSONA_KNOWLEDGE_CATEGORY,
        profileId,
        metadata: {
          slotKey: personaSlotKey(persona),
          placement: persona.placement,
          platform: persona.platform,
          market: persona.market,
          language: persona.language,
          topicId: persona.topicId,
          topicName,
          personaId: persona.id,
          personaVersion: persona.version,
          collectionId: persona.collectionId,
          confidence: profile.confidence,
          evidence: profile.evidence,
          inferred: true,
        },
        scorecard: collection?.reviewScorecard ?? null,
      },
    ])
    const candidateId = submitted.candidateIds.get(sourceKey) ?? null
    if (candidateId) {
      const update = await this.personaRepository.update(
        { id: persona.id, candidateId: IsNull() },
        { candidateId },
      )
      if (update.affected && persona.collectionId) {
        await this.collectionRepository.increment({ id: persona.collectionId }, 'candidateCount', 1)
      }
    }
    this.logger.log({
      msg: '用户画像已提交入库审批',
      personaId: persona.id,
      candidateId,
      created: submitted.created,
    })
    return { personaId: persona.id, candidateId, skipped: false }
  }
}
