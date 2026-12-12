/**
 * @file 企业画像服务
 * @description 企业画像的新建、重新生成、人工编辑、提交入库审批、列表、详情与空工作空间删除。新建时按官网域名去重（同一官网只保留一个画像），保存为 generating 后按 <画像 id>-profile-<次数> 投递生成任务；生成任务只处理 generating 且次数一致的画像，由 Agent 阅读官网生成画像（幂等键同 jobId），规范化后条件保存为 completed 并把内容版本加 1。人工编辑整体替换可编辑内容（保留置信度与依据）并把版本加 1、标记为已编辑；提交入库审批时每个内容版本只提交一次（sourceKey enterprise-profile:<画像 id>-<版本>，元数据带槽位键 enterprise:<画像 id>，知识库按槽位追加版本）。重试耗尽后由处理器调用 markFailed。
 */
import { InjectQueue } from '@nestjs/bullmq'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { type Queue, UnrecoverableError } from 'bullmq'
import { QueryFailedError, Repository } from 'typeorm'
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity'
import {
  type CreateEnterpriseProfileRequest,
  type EnterpriseProfile,
  type EnterpriseProfileContent,
  type EnterpriseProfileListQuery,
  EnterpriseProfileStatus,
  KnowledgeCandidateSource,
  KnowledgeEntryKind,
  type PageResult,
  type RegenerateEnterpriseProfileRequest,
  type UpdateEnterpriseProfileRequest,
} from '@knowframe/shared'
import { workspaceJob } from '@common/workspace/workspace-job'
import type { Env } from '@configs/env.config'
import { JobName, QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import { KnowledgeCandidateService } from '@modules/knowledge/candidates/knowledge-candidate.service'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { isLiveJobState, toErrorMessage } from '@utils/queue-job.util'
import { EnterpriseProfileEntity } from '../entities/enterprise-profile.entity'
import { EnterpriseOutputError } from '../enterprise-output'
import { toEnterpriseProfileView } from '../enterprise.mapper'
import {
  type EnterpriseProfileJobData,
  type EnterpriseProfileJobResult,
  profileJobId,
} from '../enterprise.types'
import {
  buildEnterpriseKnowledgeContent,
  enterpriseKnowledgeTitle,
  enterpriseSlotKey,
} from './enterprise-knowledge'
import { normalizeEnterpriseProfile } from './enterprise-profile-normalize'
import {
  buildEnterpriseProfilePrompt,
  enterpriseProfileJsonSchema,
} from './enterprise-profile-prompt'
import { websiteHostOf } from './enterprise-website'

/** 每个内容版本只提交一次入库审批 */
export const sourceKeyOfEnterpriseProfile = (profileId: string, revision: number): string =>
  `enterprise-profile:${profileId}-${revision}`

export const ENTERPRISE_KNOWLEDGE_CATEGORY = 'enterprise'

// jsonb 列的嵌套类型无法满足 TypeORM 的深层 Partial 类型
const contentColumn = (
  content: EnterpriseProfileContent,
): QueryDeepPartialEntity<EnterpriseProfileContent> =>
  content as QueryDeepPartialEntity<EnterpriseProfileContent>

@Injectable()
export class EnterpriseProfileService {
  private readonly logger = new Logger(EnterpriseProfileService.name)
  private readonly timeoutMs: number

  constructor(
    @InjectRepository(EnterpriseProfileEntity)
    private readonly profileRepository: Repository<EnterpriseProfileEntity>,
    @InjectQueue(QueueName.ENTERPRISE)
    private readonly queue: Queue<EnterpriseProfileJobData>,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    private readonly candidates: KnowledgeCandidateService,
    config: ConfigService<Env, true>,
  ) {
    this.timeoutMs = config.get('ENTERPRISE_PROFILE_TIMEOUT_MS', { infer: true })
  }

  /** 新建画像并投递生成任务；该官网（按域名）已有画像时返回 409 */
  async create(request: CreateEnterpriseProfileRequest): Promise<EnterpriseProfile> {
    const websiteHost = websiteHostOf(request.website)
    const duplicate = (): BusinessException =>
      BusinessException.invalidState(`该官网已有企业画像（${websiteHost}），请在原画像上重新生成`)
    if (await this.profileRepository.exists({ where: { websiteHost } })) throw duplicate()
    const result = await this.profileRepository
      .createQueryBuilder()
      .insert()
      .into(EnterpriseProfileEntity)
      .values({
        website: request.website,
        websiteHost,
        note: request.note,
        status: EnterpriseProfileStatus.GENERATING,
        attempt: 1,
        content: null,
        error: null,
        engine: null,
        revision: 0,
        edited: false,
        candidateId: null,
        candidateRevision: null,
        topicId: null,
      })
      .orIgnore()
      .returning(['id'])
      .execute()
    const id = (result.raw as Array<{ id: string }>)[0]?.id
    if (!id) throw duplicate()
    await this.enqueue(id, 1)
    this.logger.log({ msg: '已提交生成企业画像', profileId: id, websiteHost })
    return this.get(id)
  }

  /** 重新生成（可更新补充说明）；生成任务仍在执行时返回 409。生成完成前保留原来的内容 */
  async regenerate(
    id: string,
    request: RegenerateEnterpriseProfileRequest,
  ): Promise<EnterpriseProfile> {
    const profile = await this.findOrFail(id)
    if (profile.status === EnterpriseProfileStatus.GENERATING && (await this.isRunning(profile))) {
      throw BusinessException.invalidState('企业画像正在生成中，请稍后再试')
    }
    const attempt = profile.attempt + 1
    const update = await this.profileRepository.update(
      { id, attempt: profile.attempt },
      {
        status: EnterpriseProfileStatus.GENERATING,
        attempt,
        note: request.note === undefined ? profile.note : request.note,
        error: null,
      },
    )
    if (!update.affected) throw BusinessException.invalidState('企业画像状态已变化，请刷新后重试')
    await this.enqueue(id, attempt)
    this.logger.log({ msg: '已提交重新生成企业画像', profileId: id, attempt })
    return this.get(id)
  }

  async run(data: EnterpriseProfileJobData): Promise<EnterpriseProfileJobResult> {
    const profile = await this.profileRepository.findOne({ where: { id: data.profileId } })
    if (
      profile?.status !== EnterpriseProfileStatus.GENERATING ||
      profile.attempt !== data.attempt
    ) {
      this.logger.warn({
        msg: '跳过不在生成中的企业画像',
        profileId: data.profileId,
        attempt: data.attempt,
        status: profile?.status,
      })
      return { profileId: data.profileId, skipped: true }
    }
    const result = await this.agent.profileEnterprise({
      idempotencyKey: profileJobId(profile.id, profile.attempt),
      prompt: buildEnterpriseProfilePrompt({ website: profile.website, note: profile.note }),
      outputSchema: enterpriseProfileJsonSchema(),
      timeoutMs: this.timeoutMs,
    })
    let content: EnterpriseProfileContent
    try {
      content = normalizeEnterpriseProfile(result.output, profile.websiteHost)
    } catch (error) {
      // 同一官网与要求重试大概率得到同样不可用的画像
      if (error instanceof EnterpriseOutputError) {
        this.logger.warn({ msg: '企业画像不可用', profileId: profile.id, reason: error.message })
        throw new UnrecoverableError(error.message)
      }
      throw error
    }
    const update = await this.profileRepository.update(
      { id: profile.id, status: EnterpriseProfileStatus.GENERATING, attempt: profile.attempt },
      {
        status: EnterpriseProfileStatus.COMPLETED,
        content: contentColumn(content),
        engine: result.engine,
        error: null,
        revision: profile.revision + 1,
        edited: false,
      },
    )
    this.logger.log({
      msg: '企业画像生成完成',
      profileId: profile.id,
      engine: result.engine,
      products: content.products.length,
      confidence: content.confidence,
      applied: Boolean(update.affected),
    })
    return { profileId: profile.id, skipped: !update.affected }
  }

  /** 只标记仍在生成中、且次数一致的画像 */
  async markFailed(data: EnterpriseProfileJobData, error: unknown): Promise<void> {
    const message = toErrorMessage(error)
    this.logger.error({ msg: '企业画像生成失败', ...data, reason: message })
    await this.profileRepository.update(
      { id: data.profileId, status: EnterpriseProfileStatus.GENERATING, attempt: data.attempt },
      { status: EnterpriseProfileStatus.FAILED, error: message },
    )
  }

  /** 人工编辑：保留生成时的置信度与依据，版本加 1；生成中或还没有内容时返回 409 */
  async update(id: string, request: UpdateEnterpriseProfileRequest): Promise<EnterpriseProfile> {
    const profile = await this.findOrFail(id)
    const current = this.editableContent(profile)
    const content: EnterpriseProfileContent = {
      ...request,
      confidence: current.confidence,
      evidence: current.evidence,
    }
    const update = await this.profileRepository.update(
      { id, revision: profile.revision, status: profile.status },
      {
        status: EnterpriseProfileStatus.COMPLETED,
        content: contentColumn(content),
        revision: profile.revision + 1,
        edited: true,
        error: null,
      },
    )
    if (!update.affected) throw BusinessException.invalidState('企业画像已被修改，请刷新后重试')
    this.logger.log({ msg: '企业画像已人工编辑', profileId: id, revision: profile.revision + 1 })
    return this.get(id)
  }

  /** 提交当前内容版本到入库审批；同一版本重复提交返回已有候选 */
  async submitCandidate(id: string): Promise<EnterpriseProfile> {
    const profile = await this.findOrFail(id)
    const content = this.editableContent(profile)
    if (profile.candidateId && profile.candidateRevision === profile.revision) return this.get(id)
    const sourceKey = sourceKeyOfEnterpriseProfile(profile.id, profile.revision)
    const submitted = await this.candidates.submit([
      {
        source: KnowledgeCandidateSource.ENTERPRISE_PROFILE,
        sourceRef: profile.id,
        sourceKey,
        kind: KnowledgeEntryKind.ENTERPRISE,
        title: enterpriseKnowledgeTitle(content, profile.revision),
        content: buildEnterpriseKnowledgeContent({
          website: profile.website,
          revision: profile.revision,
          edited: profile.edited,
          content,
        }),
        sourceUrl: profile.website,
        category: ENTERPRISE_KNOWLEDGE_CATEGORY,
        profileId: profile.id,
        metadata: {
          slotKey: enterpriseSlotKey(profile.id),
          profileId: profile.id,
          website: profile.website,
          // 知识库按 personaVersion 判断晚审批的旧版本不顶替新版本
          personaVersion: profile.revision,
          edited: profile.edited,
          confidence: content.confidence,
          evidence: content.evidence,
        },
        scorecard: null,
      },
    ])
    const candidateId = submitted.candidateIds.get(sourceKey) ?? null
    if (candidateId) {
      await this.profileRepository.update(
        { id: profile.id, revision: profile.revision },
        { candidateId, candidateRevision: profile.revision },
      )
    }
    this.logger.log({
      msg: '企业画像已提交入库审批',
      profileId: profile.id,
      revision: profile.revision,
      candidateId,
      created: submitted.created,
    })
    return this.get(id)
  }

  async list(query: EnterpriseProfileListQuery): Promise<PageResult<EnterpriseProfile>> {
    const [profiles, total] = await this.profileRepository.findAndCount({
      order: { updatedAt: 'DESC', id: 'DESC' },
      ...toSkipTake(query),
    })
    return toPageResult(
      profiles.map(profile => toEnterpriseProfileView(profile)),
      total,
      query,
    )
  }

  async get(id: string): Promise<EnterpriseProfile> {
    const profile = await this.findOrFail(id)
    return toEnterpriseProfileView(profile)
  }

  /** 只有空企业可删除，外键同时防止检查后并发新增的数据失去归属。 */
  async remove(id: string): Promise<void> {
    await this.findOrFail(id)
    try {
      await this.profileRepository.delete({ id })
    } catch (error) {
      if (error instanceof QueryFailedError && 'code' in error && error.code === '23503') {
        throw BusinessException.invalidState('当前企业仍有业务数据，为保留记录暂不能删除')
      }
      throw error
    }
    this.logger.log({ msg: '企业画像已删除', profileId: id })
  }

  async findOrFail(id: string): Promise<EnterpriseProfileEntity> {
    const profile = await this.profileRepository.findOne({ where: { id } })
    if (!profile) throw BusinessException.notFound('企业画像', id)
    return profile
  }

  private editableContent(profile: EnterpriseProfileEntity): EnterpriseProfileContent {
    if (profile.status === EnterpriseProfileStatus.GENERATING) {
      throw BusinessException.invalidState('企业画像正在生成中，请稍后再试')
    }
    if (!profile.content) throw BusinessException.invalidState('企业画像还没有生成成功')
    return profile.content
  }

  private async isRunning(profile: EnterpriseProfileEntity): Promise<boolean> {
    return isLiveJobState(await this.queue.getJobState(profileJobId(profile.id, profile.attempt)))
  }

  /** 投递失败时把画像标记为失败，避免停留在生成中 */
  private async enqueue(profileId: string, attempt: number): Promise<void> {
    try {
      await this.queue.add(
        JobName.ENTERPRISE_PROFILE,
        workspaceJob({ profileId, attempt }, profileId),
        { jobId: profileJobId(profileId, attempt) },
      )
    } catch (error) {
      await this.profileRepository.update(
        { id: profileId, status: EnterpriseProfileStatus.GENERATING, attempt },
        {
          status: EnterpriseProfileStatus.FAILED,
          error: toErrorMessage(error, '下发画像生成失败：'),
        },
      )
      throw error
    }
  }
}
