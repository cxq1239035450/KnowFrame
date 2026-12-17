/**
 * @file 入库候选评估服务测试
 * @description 验证评估只处理当前轮次的 assessing 候选、成功后进入 pending 并保存规范化的评估结果、双分（Agent 评估分与 bot 校验分）均大于阈值时自动调用审批入库、不满足或异常时保留在 pending、Agent 失败时抛出交给队列重试，以及最终失败只标记当前轮次。
 */
import {
  KnowledgeAssessmentRecommendation,
  KnowledgeCandidateDecision,
  KnowledgeCandidateStatus,
  ScorecardSubject,
  ScorecardVerdict,
  type Scorecard,
} from '@knowframe/shared'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { IntegrationError } from '@integrations/integration.error'
import { fakeConfig, InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import { AUTO_APPROVE_DECIDED_BY } from '../candidates/knowledge-auto-decision'
import {
  KnowledgeCandidateAssessService,
  toAssessment,
} from '../candidates/knowledge-candidate-assess.service'
import type { KnowledgeCandidateEntity } from '../entities/knowledge-candidate.entity'
import { candidateRow } from './knowledge-candidate.fixtures'

const makeScorecard = (score: number): Scorecard => ({
  subject: ScorecardSubject.INTEL_COLLECTION,
  verdict: ScorecardVerdict.PASS,
  score,
  dimensions: [{ key: 'accuracy', label: '准确度', score, comment: 'ok' }],
  issues: [],
  summary: '良好',
  reviewer: { id: 'mock', label: 'Mock' },
  reviewedAt: '2026-01-01T00:00:00.000Z',
})

describe('KnowledgeCandidateAssessService', () => {
  let candidates: InMemoryRepository<KnowledgeCandidateEntity>
  let agent: MockAgentAdapter
  let reviewService: { decide: jest.Mock }
  let service: KnowledgeCandidateAssessService

  const buildService = (configOverrides: Record<string, unknown> = {}) =>
    new KnowledgeCandidateAssessService(
      candidates as never,
      agent,
      fakeConfig({
        KNOWLEDGE_ASSESS_TIMEOUT_MS: 1000,
        KNOWLEDGE_AUTO_APPROVE_ENABLED: true,
        KNOWLEDGE_AUTO_APPROVE_MIN_SCORE: 90,
        ...configOverrides,
      }) as never,
      reviewService as never,
    )

  beforeEach(() => {
    candidates = new InMemoryRepository<KnowledgeCandidateEntity>()
    agent = new MockAgentAdapter()
    reviewService = { decide: jest.fn().mockResolvedValue(undefined) }
    service = buildService()
  })

  it('评估成功后进入 pending，保存评估结果并以候选与轮次作为幂等键', async () => {
    const row = candidates.seed(candidateRow())
    const spy = jest.spyOn(agent, 'assessKnowledgeCandidate')

    const result = await service.assess({ candidateId: row.id, attempt: 1 })

    expect(result).toEqual({ candidateId: row.id, skipped: false })
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: `${row.id}-assess-1`, timeoutMs: 1000 }),
    )
    const saved = candidates.rows.get(row.id)!
    expect(saved.status).toBe(KnowledgeCandidateStatus.PENDING)
    expect(saved.assessment).toMatchObject({
      recommendation: KnowledgeAssessmentRecommendation.ACCEPT,
      engine: 'mock',
    })
    expect(saved.assessment?.assessedAt).toEqual(expect.any(String))
  })

  it('跳过过期轮次或已离开 assessing 的候选，不调用 Agent', async () => {
    const stale = candidates.seed(candidateRow({ assessAttempt: 2 }))
    const pending = candidates.seed(
      candidateRow({ sourceKey: 'intel:2', status: KnowledgeCandidateStatus.PENDING }),
    )
    const spy = jest.spyOn(agent, 'assessKnowledgeCandidate')

    expect((await service.assess({ candidateId: stale.id, attempt: 1 })).skipped).toBe(true)
    expect((await service.assess({ candidateId: pending.id, attempt: 1 })).skipped).toBe(true)
    expect((await service.assess({ candidateId: 'missing', attempt: 1 })).skipped).toBe(true)
    expect(spy).not.toHaveBeenCalled()
  })

  it('Agent 失败时抛出错误交给队列重试，候选保持 assessing', async () => {
    const row = candidates.seed(candidateRow())
    jest
      .spyOn(agent, 'assessKnowledgeCandidate')
      .mockRejectedValue(new IntegrationError('agent', 'timeout', true))

    await expect(service.assess({ candidateId: row.id, attempt: 1 })).rejects.toThrow('timeout')
    expect(candidates.rows.get(row.id)!.status).toBe(KnowledgeCandidateStatus.ASSESSING)
  })

  it('最终失败只把当前轮次的候选标记为 failed', async () => {
    const current = candidates.seed(candidateRow())
    const retried = candidates.seed(candidateRow({ sourceKey: 'intel:2', assessAttempt: 2 }))

    await service.markFailed({ candidateId: current.id, attempt: 1 }, new Error('boom'))
    await service.markFailed({ candidateId: retried.id, attempt: 1 }, new Error('boom'))

    expect(candidates.rows.get(current.id)).toMatchObject({
      status: KnowledgeCandidateStatus.FAILED,
      assessError: 'boom',
    })
    expect(candidates.rows.get(retried.id)!.status).toBe(KnowledgeCandidateStatus.ASSESSING)
  })

  describe('双分大于阈值自动入库', () => {
    const mockAssessScore = (score: number) =>
      jest.spyOn(agent, 'assessKnowledgeCandidate').mockResolvedValue({
        recommendation: KnowledgeAssessmentRecommendation.ACCEPT,
        score,
        reasons: ['内容完整可靠'],
        suggestedTitle: null,
        engine: 'mock',
        durationMs: 10,
      })

    it('Agent 评估分与 bot 校验分均大于 90 时自动审批通过', async () => {
      const row = candidates.seed(candidateRow({ scorecard: makeScorecard(92) }))
      mockAssessScore(95)

      await service.assess({ candidateId: row.id, attempt: 1 })

      expect(reviewService.decide).toHaveBeenCalledWith(
        row.id,
        {
          decision: KnowledgeCandidateDecision.APPROVE,
          decidedBy: AUTO_APPROVE_DECIDED_BY,
          note: expect.stringContaining('95'),
        },
        { automatic: true },
      )
    })

    it('任一分数不大于 90（含等于 90）或无 bot 评分表时不自动入库', async () => {
      const equalScore = candidates.seed(
        candidateRow({ sourceKey: 'intel:eq', scorecard: makeScorecard(90) }),
      )
      const lowBot = candidates.seed(
        candidateRow({ sourceKey: 'intel:low-bot', scorecard: makeScorecard(89) }),
      )
      const noBot = candidates.seed(candidateRow({ sourceKey: 'intel:no-bot', scorecard: null }))
      mockAssessScore(95)

      await service.assess({ candidateId: equalScore.id, attempt: 1 })
      await service.assess({ candidateId: lowBot.id, attempt: 1 })
      await service.assess({ candidateId: noBot.id, attempt: 1 })

      expect(reviewService.decide).not.toHaveBeenCalled()
    })

    it('关闭自动入库开关时不自动审批', async () => {
      service = buildService({ KNOWLEDGE_AUTO_APPROVE_ENABLED: false })
      const row = candidates.seed(candidateRow({ scorecard: makeScorecard(95) }))
      mockAssessScore(95)

      await service.assess({ candidateId: row.id, attempt: 1 })

      expect(reviewService.decide).not.toHaveBeenCalled()
    })

    it('自动入库失败时不抛出错误，候选仍保持 pending', async () => {
      const row = candidates.seed(candidateRow({ scorecard: makeScorecard(95) }))
      mockAssessScore(96)
      reviewService.decide.mockRejectedValue(new Error('embedding unavailable'))

      await expect(service.assess({ candidateId: row.id, attempt: 1 })).resolves.toEqual({
        candidateId: row.id,
        skipped: false,
      })
      expect(candidates.rows.get(row.id)!.status).toBe(KnowledgeCandidateStatus.PENDING)
    })
  })

  describe('toAssessment', () => {
    const raw = {
      recommendation: KnowledgeAssessmentRecommendation.REJECT,
      score: 120.4,
      reasons: [' 广告 ', '', ...Array.from({ length: 12 }, (_, i) => `理由${i}`)],
      suggestedTitle: '  ',
      engine: 'agy',
      durationMs: 1,
    }

    it('截断理由、限制分数范围，空白标题视为沿用原标题', () => {
      const assessment = toAssessment(raw, new Date('2026-01-02T00:00:00.000Z'))
      expect(assessment.score).toBe(100)
      expect(assessment.reasons).toHaveLength(10)
      expect(assessment.reasons[0]).toBe('广告')
      expect(assessment.suggestedTitle).toBeNull()
      expect(assessment.assessedAt).toBe('2026-01-02T00:00:00.000Z')
    })

    it('没有任何理由时判定为不可重试的错误', () => {
      expect(() => toAssessment({ ...raw, reasons: [' '] }, new Date())).toThrow(IntegrationError)
    })
  })
})
