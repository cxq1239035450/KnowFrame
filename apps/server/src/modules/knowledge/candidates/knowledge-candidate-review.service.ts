/**
 * @file 入库审批服务
 * @description 当前企业的入库候选查询、统计、人工审批与重新评估。审批只能针对 pending 候选，没有归属企业的候选不能通过（归属在提交时确定，审批不可更改）：通过时先在事务与行锁之外生成向量，再在同一事务内锁定候选、复核状态与待写内容、按候选的幂等键写入条目与版本并记录审批结果（任一步失败整体回滚，候选保持 pending），驳回只记录结果；重复提交相同结论幂等返回，其他状态返回 409。重新评估只允许评估失败或评估中断（队列中已无当前轮次任务）的候选，先条件推进 assessAttempt 再下发评估任务。事务提交后关联真实评估轮次与原采集调用。
 */
import { InjectQueue } from '@nestjs/bullmq'
import { Injectable, Logger, Optional } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { DataSource, Repository } from 'typeorm'
import { z } from 'zod'
import {
  AgentFeedbackKind,
  AgentOperation,
  type DecideKnowledgeCandidateRequest,
  IntelCollector,
  type KnowledgeCandidate,
  KnowledgeCandidateDecision,
  type KnowledgeCandidateListQuery,
  KnowledgeCandidateSource,
  type KnowledgeCandidateStats,
  KnowledgeCandidateStatus,
  KNOWLEDGE_PROFILE_REQUIRED_HINT,
  type PageResult,
} from '@knowframe/shared'
import { AgentTraceService } from '@common/agent-trace/agent-trace.service'
import { workspaceJob } from '@common/workspace/workspace-job'
import { JobName, QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { isLiveJobState, toErrorMessage } from '@utils/queue-job.util'
import { KnowledgeCandidateEntity } from '../entities/knowledge-candidate.entity'
import {
  type CandidateIngestInput,
  candidateEmbeddingText,
  KnowledgeIngestService,
} from '../ingest/knowledge-ingest.service'
import { toKnowledgeCandidateView } from '../knowledge.mapper'
import { scopeToProfile } from '../knowledge-profile-scope'
import type { KnowledgeAssessJobData } from '../knowledge.types'
import { assessJobId } from './knowledge-candidate.service'

const AgentCollectionSchema = z.object({
  collectionId: z.uuid(),
  collector: z.literal(IntelCollector.AGENT),
})

const DECISION_STATUS: Record<KnowledgeCandidateDecision, KnowledgeCandidateStatus> = {
  [KnowledgeCandidateDecision.APPROVE]: KnowledgeCandidateStatus.APPROVED,
  [KnowledgeCandidateDecision.REJECT]: KnowledgeCandidateStatus.REJECTED,
}

/** 写入知识库的内容：优先使用 Agent 建议的标题，元数据附带候选、评估与评分表摘要以便溯源 */
export function toCandidateIngestInput(candidate: KnowledgeCandidateEntity): CandidateIngestInput {
  const { assessment, scorecard } = candidate
  return {
    sourceKey: candidate.sourceKey,
    kind: candidate.kind,
    title: assessment?.suggestedTitle ?? candidate.title,
    category: candidate.category,
    content: candidate.content,
    sourceUrl: candidate.sourceUrl,
    profileId: candidate.profileId,
    metadata: {
      ...candidate.metadata,
      candidateId: candidate.id,
      candidateSource: candidate.source,
      candidateSourceRef: candidate.sourceRef,
      assessment,
      scorecard: scorecard
        ? {
            verdict: scorecard.verdict,
            score: scorecard.score,
            reviewer: scorecard.reviewer.id,
            reviewedAt: scorecard.reviewedAt,
          }
        : null,
    },
  }
}

@Injectable()
export class KnowledgeCandidateReviewService {
  private readonly logger = new Logger(KnowledgeCandidateReviewService.name)

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(KnowledgeCandidateEntity)
    private readonly candidateRepository: Repository<KnowledgeCandidateEntity>,
    @InjectQueue(QueueName.KNOWLEDGE)
    private readonly queue: Queue<KnowledgeAssessJobData>,
    private readonly ingest: KnowledgeIngestService,
    @Optional() private readonly trace?: AgentTraceService,
  ) {}

  /** 待审批列表按提交先后排列（先到先审），其他列表按创建时间倒序 */
  async list(query: KnowledgeCandidateListQuery): Promise<PageResult<KnowledgeCandidate>> {
    const direction = query.status === KnowledgeCandidateStatus.PENDING ? 'ASC' : 'DESC'
    const [items, total] = await this.candidateRepository.findAndCount({
      where: scopeToProfile<KnowledgeCandidateEntity>(
        {
          ...(query.status && { status: query.status }),
          ...(query.source && { source: query.source }),
        },
        query.profileId,
      ),
      order: { createdAt: direction, id: direction },
      ...toSkipTake(query),
    })
    return toPageResult(items.map(toKnowledgeCandidateView), total, query)
  }

  async stats(): Promise<KnowledgeCandidateStats> {
    const statuses = Object.values(KnowledgeCandidateStatus)
    const counts = await Promise.all(
      statuses.map(status =>
        this.candidateRepository.count({
          where: scopeToProfile<KnowledgeCandidateEntity>({ status }),
        }),
      ),
    )
    const stats: KnowledgeCandidateStats = {
      assessing: 0,
      pending: 0,
      approved: 0,
      rejected: 0,
      failed: 0,
    }
    statuses.forEach((status, index) => {
      stats[status] = counts[index] ?? 0
    })
    return stats
  }

  async get(id: string): Promise<KnowledgeCandidate> {
    return toKnowledgeCandidateView(await this.findOrFail(id))
  }

  /**
   * 审批候选。通过时先在事务与行锁之外生成向量（外部调用可能耗时较长），再在一个事务内锁定候选、
   * 复核状态与内容、写入条目与版本并更新候选状态：任一步失败整体回滚，候选保持 pending。
   */
  async decide(
    id: string,
    request: DecideKnowledgeCandidateRequest,
    options: { automatic?: boolean } = {},
  ): Promise<KnowledgeCandidate> {
    const snapshot = await this.findOrFail(id)
    const approving = request.decision === KnowledgeCandidateDecision.APPROVE
    const pendingApproval = approving && snapshot.status === KnowledgeCandidateStatus.PENDING
    // 归属在提交时确定，审批不允许把缺少归属的旧候选补填为当前企业
    if (pendingApproval && !snapshot.profileId) {
      throw BusinessException.invalidState(
        `该候选没有归属企业，不能入库。${KNOWLEDGE_PROFILE_REQUIRED_HINT}`,
      )
    }
    const prepared = pendingApproval ? toCandidateIngestInput(snapshot) : null
    const embeddedText = prepared ? candidateEmbeddingText(prepared) : null
    const embedding = prepared ? await this.ingest.embedCandidate(prepared) : null

    const { final, decidedNow } = await this.dataSource.transaction(async manager => {
      // 行锁使并发审批串行执行：后到的请求看到的是已审批的状态
      const locked = await manager.findOne(KnowledgeCandidateEntity, {
        where: scopeToProfile<KnowledgeCandidateEntity>({ id }),
        lock: { mode: 'pessimistic_write' },
      })
      if (!locked) throw BusinessException.notFound('入库候选', id)
      if (locked.status !== KnowledgeCandidateStatus.PENDING) {
        return { final: locked, decidedNow: false }
      }

      let entryId: string | null = null
      if (approving) {
        const input = toCandidateIngestInput(locked)
        // 生成向量后候选可能被重新评估（标题变化）或在读取后才进入 pending，向量与待写内容不一致时不能入库
        if (!embedding || candidateEmbeddingText(input) !== embeddedText) {
          throw BusinessException.invalidState('入库候选内容在审批过程中发生变化，请刷新后重试')
        }
        entryId = (await this.ingest.ingestCandidate(manager, input, embedding)).entryId
      }
      const changes = {
        status: DECISION_STATUS[request.decision],
        decision: request.decision,
        decidedBy: request.decidedBy,
        decisionNote: request.note ?? null,
        decidedAt: new Date(),
        ...(entryId && { entryId }),
      }
      await manager.update(
        KnowledgeCandidateEntity,
        { id, status: KnowledgeCandidateStatus.PENDING },
        changes,
      )
      return { final: { ...locked, ...changes }, decidedNow: true }
    })

    if (final.status !== DECISION_STATUS[request.decision]) {
      throw BusinessException.invalidState(
        `入库候选当前状态为 ${final.status}，只能审批待审批（pending）的候选`,
      )
    }
    if (decidedNow) {
      // 审批人名称由调用者填写，不能据此判断审批来源。
      await this.recordDecision(final, options.automatic === true)
      this.logger.log({
        msg: '入库候选已审批',
        candidateId: id,
        decision: request.decision,
        decidedBy: request.decidedBy,
        entryId: final.entryId,
      })
    }
    return this.get(id)
  }

  private async recordDecision(
    candidate: KnowledgeCandidateEntity,
    automatic: boolean,
  ): Promise<void> {
    if (!this.trace) return
    const kind =
      candidate.decision === KnowledgeCandidateDecision.REJECT
        ? AgentFeedbackKind.REJECTED
        : automatic
          ? AgentFeedbackKind.AUTO_APPROVED
          : AgentFeedbackKind.APPROVED
    const event = { kind, eventKey: `decision-${candidate.id}`, artifactId: candidate.id }
    await this.trace.feedback(
      {
        operation: AgentOperation.ASSESS_KNOWLEDGE_CANDIDATE,
        key: assessJobId(candidate.id, candidate.assessAttempt),
      },
      event,
    )
    // 同一份资料可能在多个批次出现，只追溯首个提交候选时明确标注的 Agent 来源。
    if (candidate.source !== KnowledgeCandidateSource.INTEL) return
    const origin = AgentCollectionSchema.safeParse(candidate.metadata)
    if (!origin.success) return
    await this.trace.feedback(
      { operation: AgentOperation.COLLECT_INTEL, key: `${origin.data.collectionId}-collect` },
      event,
    )
  }

  async retryAssessment(id: string): Promise<KnowledgeCandidate> {
    const candidate = await this.findOrFail(id)
    await this.assertRetryable(candidate)

    const attempt = candidate.assessAttempt + 1
    const result = await this.candidateRepository.update(
      { id, status: candidate.status, assessAttempt: candidate.assessAttempt },
      { status: KnowledgeCandidateStatus.ASSESSING, assessAttempt: attempt, assessError: null },
    )
    if (!result.affected) {
      throw BusinessException.invalidState('该候选已被其他请求重新评估，请刷新后重试')
    }

    try {
      await this.queue.add(JobName.KNOWLEDGE_ASSESS, workspaceJob({ candidateId: id, attempt }), {
        jobId: assessJobId(id, attempt),
      })
    } catch (error) {
      await this.candidateRepository.update(
        { id, status: KnowledgeCandidateStatus.ASSESSING, assessAttempt: attempt },
        {
          status: KnowledgeCandidateStatus.FAILED,
          assessError: toErrorMessage(error, '下发评估失败：'),
        },
      )
      throw error
    }
    this.logger.log({ msg: '已重新提交入库评估', candidateId: id, attempt })
    return this.get(id)
  }

  private async assertRetryable(candidate: KnowledgeCandidateEntity): Promise<void> {
    if (candidate.status === KnowledgeCandidateStatus.FAILED) return
    if (candidate.status === KnowledgeCandidateStatus.ASSESSING) {
      const state = await this.queue.getJobState(assessJobId(candidate.id, candidate.assessAttempt))
      if (!isLiveJobState(state)) return
      throw BusinessException.invalidState('该候选正在评估中，请稍后再试')
    }
    throw BusinessException.invalidState(
      `入库候选当前状态为 ${candidate.status}，只能重新评估评估失败或中断的候选`,
    )
  }

  private async findOrFail(id: string): Promise<KnowledgeCandidateEntity> {
    const candidate = await this.candidateRepository.findOne({
      where: scopeToProfile<KnowledgeCandidateEntity>({ id }),
    })
    if (!candidate) throw BusinessException.notFound('入库候选', id)
    return candidate
  }
}
