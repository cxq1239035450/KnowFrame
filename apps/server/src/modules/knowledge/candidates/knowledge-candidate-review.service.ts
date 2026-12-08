/**
 * @file 入库审批服务
 * @description 入库候选的查询、统计、人工审批与重新评估。审批只能针对 pending 候选：通过时在行锁内按候选的幂等键写入知识库并记录审批结果，驳回只记录结果；重复提交相同结论幂等返回，其他状态返回 409。重新评估只允许评估失败或评估中断（队列中已无当前轮次任务）的候选，先条件推进 assessAttempt 再下发评估任务。
 */
import { InjectQueue } from '@nestjs/bullmq'
import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { DataSource, Repository } from 'typeorm'
import {
  type DecideKnowledgeCandidateRequest,
  type KnowledgeCandidate,
  KnowledgeCandidateDecision,
  type KnowledgeCandidateListQuery,
  type KnowledgeCandidateStats,
  KnowledgeCandidateStatus,
  type PageResult,
} from '@knowframe/shared'
import { JobName, QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { isLiveJobState, toErrorMessage } from '@utils/queue-job.util'
import { KnowledgeCandidateEntity } from '../entities/knowledge-candidate.entity'
import {
  type CandidateIngestInput,
  KnowledgeIngestService,
} from '../ingest/knowledge-ingest.service'
import { toKnowledgeCandidateView } from '../knowledge.mapper'
import type { KnowledgeAssessJobData } from '../knowledge.types'
import { assessJobId } from './knowledge-candidate.service'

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
  ) {}

  /** 待审批列表按提交先后排列（先到先审），其他列表按创建时间倒序 */
  async list(query: KnowledgeCandidateListQuery): Promise<PageResult<KnowledgeCandidate>> {
    const direction = query.status === KnowledgeCandidateStatus.PENDING ? 'ASC' : 'DESC'
    const [items, total] = await this.candidateRepository.findAndCount({
      where: {
        ...(query.status && { status: query.status }),
        ...(query.source && { source: query.source }),
      },
      order: { createdAt: direction, id: direction },
      ...toSkipTake(query),
    })
    return toPageResult(items.map(toKnowledgeCandidateView), total, query)
  }

  async stats(): Promise<KnowledgeCandidateStats> {
    const statuses = Object.values(KnowledgeCandidateStatus)
    const counts = await Promise.all(
      statuses.map(status => this.candidateRepository.count({ where: { status } })),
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

  async decide(id: string, request: DecideKnowledgeCandidateRequest): Promise<KnowledgeCandidate> {
    await this.findOrFail(id)
    const final = await this.dataSource.transaction(async manager => {
      // 行锁使并发审批串行执行：后到的请求看到的是已审批的状态
      const locked = await manager.findOne(KnowledgeCandidateEntity, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      })
      if (!locked) throw BusinessException.notFound('入库候选', id)
      if (locked.status !== KnowledgeCandidateStatus.PENDING) return locked

      const entryId =
        request.decision === KnowledgeCandidateDecision.APPROVE
          ? (await this.ingest.ingestCandidate(toCandidateIngestInput(locked))).entryId
          : null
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
      this.logger.log({
        msg: '入库候选已审批',
        candidateId: id,
        decision: request.decision,
        decidedBy: request.decidedBy,
        entryId,
      })
      return { ...locked, ...changes }
    })

    if (final.status !== DECISION_STATUS[request.decision]) {
      throw BusinessException.invalidState(
        `入库候选当前状态为 ${final.status}，只能审批待审批（pending）的候选`,
      )
    }
    return this.get(id)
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
      await this.queue.add(
        JobName.KNOWLEDGE_ASSESS,
        { candidateId: id, attempt },
        { jobId: assessJobId(id, attempt) },
      )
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
    const candidate = await this.candidateRepository.findOne({ where: { id } })
    if (!candidate) throw BusinessException.notFound('入库候选', id)
    return candidate
  }
}
