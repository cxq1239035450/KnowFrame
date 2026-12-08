/**
 * @file 入库审批服务测试
 * @description 验证审批只针对 pending 候选：通过时按候选写入知识库一次并记录审批结果，驳回不入库，重复提交相同结论幂等，其他状态返回 409；以及列表排序、状态统计与重新评估的条件。
 */
import {
  type DecideKnowledgeCandidateRequest,
  ErrorCode,
  KnowledgeCandidateDecision,
  KnowledgeCandidateSource,
  KnowledgeCandidateStatus,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { FakeQueue, InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import {
  KnowledgeCandidateReviewService,
  toCandidateIngestInput,
} from '../candidates/knowledge-candidate-review.service'
import type { KnowledgeCandidateEntity } from '../entities/knowledge-candidate.entity'
import { ASSESSMENT, candidateRow, SCORECARD } from './knowledge-candidate.fixtures'

const ENTRY_ID = '00000000-0000-4000-8000-000000000001'
const { APPROVE, REJECT } = KnowledgeCandidateDecision

const req = (
  decision: KnowledgeCandidateDecision,
  decidedBy = 'a',
  note?: string,
): DecideKnowledgeCandidateRequest => ({ decision, decidedBy, note })

describe('KnowledgeCandidateReviewService', () => {
  let candidates: InMemoryRepository<KnowledgeCandidateEntity>
  let queue: FakeQueue
  let ingest: { ingestCandidate: jest.Mock }
  let service: KnowledgeCandidateReviewService

  const pending = (overrides: Partial<KnowledgeCandidateEntity> = {}): KnowledgeCandidateEntity =>
    candidates.seed(
      candidateRow({
        status: KnowledgeCandidateStatus.PENDING,
        assessment: ASSESSMENT,
        ...overrides,
      }),
    )

  const expectConflict = async (promise: Promise<unknown>): Promise<void> => {
    const error: unknown = await promise.catch((e: unknown) => e)
    expect(error).toBeInstanceOf(BusinessException)
    expect((error as BusinessException).errorCode).toBe(ErrorCode.INVALID_STATE)
    expect((error as BusinessException).getStatus()).toBe(409)
  }

  beforeEach(() => {
    candidates = new InMemoryRepository<KnowledgeCandidateEntity>()
    queue = new FakeQueue()
    ingest = { ingestCandidate: jest.fn(async () => ({ entryId: ENTRY_ID, created: true })) }
    const manager = {
      findOne: (_entity: unknown, options: { where: Record<string, unknown> }) =>
        candidates.findOne(options),
      update: (_entity: unknown, where: Record<string, unknown>, patch: object) =>
        candidates.update(where, patch),
    }
    const dataSource = {
      transaction: jest.fn(async (fn: (m: typeof manager) => unknown) => fn(manager)),
    }
    service = new KnowledgeCandidateReviewService(
      dataSource as never,
      candidates as never,
      queue as never,
      ingest as never,
    )
  })

  describe('decide', () => {
    it('通过时按建议标题写入知识库，并记录审批结果与条目 id', async () => {
      const row = pending()
      const view = await service.decide(row.id, req(APPROVE, 'alice', '可用'))

      expect(ingest.ingestCandidate).toHaveBeenCalledTimes(1)
      expect(ingest.ingestCandidate).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceKey: 'intel:hash-1',
          title: '更好的标题',
          metadata: expect.objectContaining({
            contentHash: 'hash-1',
            candidateId: row.id,
            assessment: ASSESSMENT,
            scorecard: expect.objectContaining({ verdict: SCORECARD.verdict, score: 64 }),
          }),
        }),
      )
      expect(view).toMatchObject({
        status: KnowledgeCandidateStatus.APPROVED,
        entryId: ENTRY_ID,
        decision: { decision: 'approve', decidedBy: 'alice', note: '可用' },
      })
    })

    it('重复通过幂等返回，不会再次入库', async () => {
      const row = pending()
      const request = req(APPROVE, 'alice')
      await service.decide(row.id, request)
      const again = await service.decide(row.id, request)

      expect(again.status).toBe(KnowledgeCandidateStatus.APPROVED)
      expect(ingest.ingestCandidate).toHaveBeenCalledTimes(1)
    })

    it('驳回只记录审批结果，不写入知识库', async () => {
      const row = pending()
      const view = await service.decide(row.id, req(REJECT, 'bob'))
      expect(ingest.ingestCandidate).not.toHaveBeenCalled()
      expect(view).toMatchObject({
        status: KnowledgeCandidateStatus.REJECTED,
        entryId: null,
        decision: { decision: 'reject', decidedBy: 'bob', note: null },
      })
    })

    it('非 pending 状态或结论与已审批结果相反时返回 409', async () => {
      const assessing = candidates.seed(candidateRow())
      await expectConflict(service.decide(assessing.id, req(APPROVE)))
      const rejected = pending({ sourceKey: 'intel:2' })
      await service.decide(rejected.id, req(REJECT))
      await expectConflict(service.decide(rejected.id, req(APPROVE)))
      expect(ingest.ingestCandidate).not.toHaveBeenCalled()
    })

    it('候选不存在时返回 404', async () => {
      await expect(service.decide('missing', req(REJECT))).rejects.toMatchObject({
        errorCode: ErrorCode.NOT_FOUND,
      })
    })

    it('入库失败时候选保持 pending', async () => {
      const row = pending()
      ingest.ingestCandidate.mockRejectedValue(new Error('embed failed'))
      await expect(service.decide(row.id, req(APPROVE))).rejects.toThrow('embed failed')
      expect(candidates.rows.get(row.id)!.status).toBe(KnowledgeCandidateStatus.PENDING)
    })
  })

  it('没有建议标题时沿用原标题，没有评分表时元数据中为 null', () => {
    const input = toCandidateIngestInput({
      ...(candidateRow({ assessment: null, scorecard: null }) as KnowledgeCandidateEntity),
      id: 'c1',
    })
    expect(input.title).toBe('原标题')
    expect(input.metadata).toMatchObject({ candidateId: 'c1', scorecard: null })
  })

  it('待审批列表按提交先后排列，其他按创建时间倒序，并支持来源过滤', async () => {
    const first = pending({ sourceKey: 'a' })
    const second = pending({ sourceKey: 'b' })
    candidates.seed(
      candidateRow({ sourceKey: 'c', source: KnowledgeCandidateSource.VIDEO_ANALYSIS }),
    )

    const queueView = await service.list({
      status: KnowledgeCandidateStatus.PENDING,
      page: 1,
      pageSize: 20,
    })
    expect(queueView.items.map(item => item.id)).toEqual([first.id, second.id])

    const all = await service.list({ page: 1, pageSize: 2 })
    expect(all.total).toBe(3)
    expect(all.items.map(item => item.sourceKey)).toEqual(['c', 'b'])

    const analyses = await service.list({
      source: KnowledgeCandidateSource.VIDEO_ANALYSIS,
      page: 1,
      pageSize: 20,
    })
    expect(analyses.items.map(item => item.sourceKey)).toEqual(['c'])
  })

  it('统计各状态的候选数量', async () => {
    pending({ sourceKey: 'a' })
    pending({ sourceKey: 'b' })
    candidates.seed(candidateRow({ sourceKey: 'c', status: KnowledgeCandidateStatus.FAILED }))
    expect(await service.stats()).toEqual({
      assessing: 0,
      pending: 2,
      approved: 0,
      rejected: 0,
      failed: 1,
    })
  })

  describe('retryAssessment', () => {
    it('评估失败的候选推进轮次后重新下发评估任务', async () => {
      const row = candidates.seed(
        candidateRow({ status: KnowledgeCandidateStatus.FAILED, assessError: 'boom' }),
      )
      const view = await service.retryAssessment(row.id)

      expect(view).toMatchObject({ status: KnowledgeCandidateStatus.ASSESSING, assessError: null })
      expect(candidates.rows.get(row.id)!.assessAttempt).toBe(2)
      expect(queue.jobs).toEqual([
        expect.objectContaining({
          data: { candidateId: row.id, attempt: 2 },
          opts: { jobId: `${row.id}-assess-2` },
        }),
      ])
    })

    it('评估中断（队列中已无当前轮次任务）时允许重新评估，评估中时返回 409', async () => {
      const interrupted = candidates.seed(candidateRow())
      await service.retryAssessment(interrupted.id)
      expect(candidates.rows.get(interrupted.id)!.assessAttempt).toBe(2)

      await expectConflict(service.retryAssessment(interrupted.id))
    })

    it('待审批或已审批的候选不能重新评估', async () => {
      await expectConflict(service.retryAssessment(pending().id))
      expect(queue.jobs).toHaveLength(0)
    })

    it('下发失败时候选标记为 failed 并抛出错误', async () => {
      const row = candidates.seed(candidateRow({ status: KnowledgeCandidateStatus.FAILED }))
      queue.add.mockRejectedValueOnce(new Error('redis down'))
      await expect(service.retryAssessment(row.id)).rejects.toThrow('redis down')
      expect(candidates.rows.get(row.id)).toMatchObject({
        status: KnowledgeCandidateStatus.FAILED,
        assessError: '下发评估失败：redis down',
        assessAttempt: 2,
      })
    })
  })
})
