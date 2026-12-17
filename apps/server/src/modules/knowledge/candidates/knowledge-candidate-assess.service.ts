/**
 * @file 入库候选评估服务
 * @description 执行 knowledge 队列中的候选评估任务：只处理状态为 assessing 且 assessAttempt 与任务一致的候选（过期任务直接跳过），组织提示词交给 Agent 评估，规范化并校验评估结果后条件更新为 pending；若开启自动入库且 Agent 评估分与 bot 校验分均大于阈值，立即调用审批服务自动写入知识库（自动入库失败时候选保持 pending 等待人工处理）。重试耗尽或不可重试时由处理器调用 markFailed 把候选标记为 failed。只在 worker 中提供。
 */
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import {
  type KnowledgeAssessment,
  KnowledgeAssessmentSchema,
  KnowledgeCandidateStatus,
} from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import {
  AGENT_PORT,
  type AgentPort,
  type AssessKnowledgeResult,
} from '@integrations/agent/agent.port'
import { IntegrationError } from '@integrations/integration.error'
import { toErrorMessage } from '@utils/queue-job.util'
import { KnowledgeCandidateEntity } from '../entities/knowledge-candidate.entity'
import type { KnowledgeAssessJobData } from '../knowledge.types'
import { buildKnowledgeAssessPrompt } from './knowledge-assess-prompt'
import { type AutoApprovePolicy, evaluateAutoApprove } from './knowledge-auto-decision'
import { KnowledgeCandidateReviewService } from './knowledge-candidate-review.service'
import { assessJobId } from './knowledge-candidate.service'

export interface KnowledgeAssessJobResult {
  candidateId: string
  /** 候选已过期（被重新评估或已离开 assessing）时为 true */
  skipped: boolean
}

const MAX_REASONS = 10
const MAX_REASON_LENGTH = 500
const MAX_TITLE_LENGTH = 200

/** Agent 的理由条数与长度可能超出 schema 上限，截断后再校验，避免为格式问题浪费一次评估 */
export function toAssessment(result: AssessKnowledgeResult, assessedAt: Date): KnowledgeAssessment {
  const reasons = result.reasons
    .map(reason => reason.trim().slice(0, MAX_REASON_LENGTH))
    .filter(Boolean)
    .slice(0, MAX_REASONS)
  const title = result.suggestedTitle?.trim().slice(0, MAX_TITLE_LENGTH)
  const parsed = KnowledgeAssessmentSchema.safeParse({
    recommendation: result.recommendation,
    score: Math.round(Math.min(100, Math.max(0, result.score))),
    reasons,
    suggestedTitle: title || null,
    engine: result.engine,
    assessedAt: assessedAt.toISOString(),
  })
  if (!parsed.success) {
    throw new IntegrationError(
      'agent',
      `Agent 返回的入库评估不合法：${parsed.error.message}`,
      false,
    )
  }
  return parsed.data
}

@Injectable()
export class KnowledgeCandidateAssessService {
  private readonly logger = new Logger(KnowledgeCandidateAssessService.name)
  private readonly timeoutMs: number
  private readonly autoApprovePolicy: AutoApprovePolicy

  constructor(
    @InjectRepository(KnowledgeCandidateEntity)
    private readonly candidateRepository: Repository<KnowledgeCandidateEntity>,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    config: ConfigService<Env, true>,
    private readonly reviewService: KnowledgeCandidateReviewService,
  ) {
    this.timeoutMs = config.get('KNOWLEDGE_ASSESS_TIMEOUT_MS', { infer: true })
    this.autoApprovePolicy = {
      enabled: config.get('KNOWLEDGE_AUTO_APPROVE_ENABLED', { infer: true }),
      minScore: config.get('KNOWLEDGE_AUTO_APPROVE_MIN_SCORE', { infer: true }),
    }
  }

  async assess(data: KnowledgeAssessJobData): Promise<KnowledgeAssessJobResult> {
    const candidate = await this.candidateRepository.findOne({ where: { id: data.candidateId } })
    if (
      candidate?.status !== KnowledgeCandidateStatus.ASSESSING ||
      candidate.assessAttempt !== data.attempt
    ) {
      this.logger.warn({
        msg: '跳过过期的入库评估任务',
        candidateId: data.candidateId,
        attempt: data.attempt,
        currentAttempt: candidate?.assessAttempt,
        currentStatus: candidate?.status,
      })
      return { candidateId: data.candidateId, skipped: true }
    }

    const result = await this.agent.assessKnowledgeCandidate({
      idempotencyKey: assessJobId(candidate.id, data.attempt),
      prompt: buildKnowledgeAssessPrompt(candidate),
      timeoutMs: this.timeoutMs,
    })
    const assessment = toAssessment(result, new Date())
    const update = await this.candidateRepository.update(
      {
        id: candidate.id,
        status: KnowledgeCandidateStatus.ASSESSING,
        assessAttempt: data.attempt,
      },
      { status: KnowledgeCandidateStatus.PENDING, assessment, assessError: null },
    )
    this.logger.log({
      msg: '入库评估完成',
      candidateId: candidate.id,
      attempt: data.attempt,
      recommendation: assessment.recommendation,
      score: assessment.score,
      engine: assessment.engine,
      durationMs: result.durationMs,
      applied: Boolean(update.affected),
    })
    if (update.affected) {
      await this.tryAutoApprove(candidate, assessment)
    }
    return { candidateId: candidate.id, skipped: !update.affected }
  }

  /** 双分均大于阈值时自动调用审批入库；失败只记警告，候选保持 pending 等待人工处理 */
  private async tryAutoApprove(
    candidate: KnowledgeCandidateEntity,
    assessment: KnowledgeAssessment,
  ): Promise<void> {
    const request = evaluateAutoApprove(assessment, candidate.scorecard, this.autoApprovePolicy)
    if (!request) return
    try {
      await this.reviewService.decide(candidate.id, request, { automatic: true })
      this.logger.log({
        msg: '入库候选满足双分阈值，已自动入库',
        candidateId: candidate.id,
        assessScore: assessment.score,
        botScore: candidate.scorecard?.score,
        minScore: this.autoApprovePolicy.minScore,
      })
    } catch (error) {
      this.logger.warn({
        msg: '入库候选自动入库失败，保留为待人工审批',
        candidateId: candidate.id,
        reason: toErrorMessage(error),
      })
    }
  }

  /** 只标记仍在评估该轮次的候选，已被重新评估的候选不受影响 */
  async markFailed(data: KnowledgeAssessJobData, error: unknown): Promise<void> {
    const message = toErrorMessage(error)
    this.logger.error({
      msg: '入库评估失败',
      candidateId: data.candidateId,
      attempt: data.attempt,
      reason: message,
    })
    await this.candidateRepository.update(
      {
        id: data.candidateId,
        status: KnowledgeCandidateStatus.ASSESSING,
        assessAttempt: data.attempt,
      },
      { status: KnowledgeCandidateStatus.FAILED, assessError: message },
    )
  }
}
