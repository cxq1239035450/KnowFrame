/**
 * @file 入库审批服务测试
 * @description 验证审批只针对 pending 候选：通过时先在事务外生成向量，再在同一事务内锁定候选、写入知识库一次并记录审批结果；写入失败或内容在审批过程中变化时候选保持 pending；没有归属企业的候选不能通过（只能驳回）；驳回不入库，重复提交相同结论幂等，其他状态返回 409；以及按归属企业筛选、列表排序、状态统计与重新评估的条件。核对反馈时序、评估轮次和采集归因。
 */
import {
  AgentFeedbackKind,
  type DecideKnowledgeCandidateRequest,
  ErrorCode,
  IntelCollector,
  KnowledgeCandidateDecision,
  KnowledgeCandidateSource,
  KnowledgeCandidateStatus,
  KNOWLEDGE_PROFILE_REQUIRED_HINT,
} from '@knowframe/shared'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { BusinessException } from '@exceptions/business.exception'
import { FakeQueue, InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import { AUTO_APPROVE_DECIDED_BY } from '../candidates/knowledge-auto-decision'
import {
  KnowledgeCandidateReviewService,
  toCandidateIngestInput,
} from '../candidates/knowledge-candidate-review.service'
import type { KnowledgeCandidateEntity } from '../entities/knowledge-candidate.entity'
import {
  ASSESSMENT,
  candidateRow,
  OWNER_PROFILE_ID,
  SCORECARD,
} from './knowledge-candidate.fixtures'

const ENTRY_ID = '00000000-0000-4000-8000-000000000001'
const EMBEDDING = [0.1, 0.2]
const { APPROVE, REJECT } = KnowledgeCandidateDecision

const req = (
  decision: KnowledgeCandidateDecision,
  decidedBy = 'a',
  note?: string,
): DecideKnowledgeCandidateRequest => ({ decision, decidedBy, note })

describe('KnowledgeCandidateReviewService', () => {
  let candidates: InMemoryRepository<KnowledgeCandidateEntity>
  let queue: FakeQueue
  let ingest: { embedCandidate: jest.Mock; ingestCandidate: jest.Mock }
  let events: string[]
  let manager: { findOne: jest.Mock; update: jest.Mock }
  let dataSource: { transaction: jest.Mock }
  let service: KnowledgeCandidateReviewService
  const feedback = jest.fn()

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
    feedback.mockReset()
    candidates = new InMemoryRepository<KnowledgeCandidateEntity>()
    queue = new FakeQueue()
    events = []
    ingest = {
      embedCandidate: jest.fn(async () => {
        events.push('embed')
        return EMBEDDING
      }),
      ingestCandidate: jest.fn(async () => {
        events.push('ingest')
        return { entryId: ENTRY_ID, created: true }
      }),
    }
    manager = {
      findOne: jest.fn((_entity: unknown, options: { where: Record<string, unknown> }) => {
        events.push('lock')
        return candidates.findOne(options)
      }),
      update: jest.fn((_entity: unknown, where: Record<string, unknown>, patch: object) => {
        events.push('update')
        return candidates.update(where, patch)
      }),
    }
    dataSource = {
      transaction: jest.fn(async (fn: (m: typeof manager) => unknown) => {
        events.push('begin')
        const result = await fn(manager)
        events.push('commit')
        return result
      }),
    }
    service = new KnowledgeCandidateReviewService(
      dataSource as never,
      candidates as never,
      queue as never,
      ingest as never,
      { feedback } as never,
    )
  })

  describe('decide', () => {
    it('只在事务提交后给实际评估轮次和原采集各记一次反馈，不记录备注或审批人', async () => {
      const collectionId = '00000000-0000-4000-8000-000000000088'
      const key = `${collectionId}-collect`
      const row = pending({
        assessAttempt: 3,
        metadata: { collectionId, collector: IntelCollector.AGENT },
      })
      feedback.mockImplementation(() => events.push('feedback'))
      const request = req(APPROVE, 'alice', '审批备注')
      await service.decide(row.id, request)
      expect(events.slice(-3)).toEqual(['commit', 'feedback', 'feedback'])
      await service.decide(row.id, request)
      const event = {
        kind: AgentFeedbackKind.APPROVED,
        eventKey: `decision-${row.id}`,
        artifactId: row.id,
      }
      expect(feedback.mock.calls).toEqual([
        [{ operation: 'assessKnowledgeCandidate', key: `${row.id}-assess-3` }, event],
        [{ operation: 'collectIntel', key }, event],
      ])
    })

    it('不把自动审批当成人工确认，爬虫批次不记采集反馈', async () => {
      const row = pending({
        metadata: { collectionId: ENTRY_ID, collector: IntelCollector.CRAWLER },
      })
      await service.decide(row.id, req(APPROVE, AUTO_APPROVE_DECIDED_BY), { automatic: true })
      expect(feedback).toHaveBeenCalledTimes(1)
      expect(feedback).toHaveBeenCalledWith(
        { operation: 'assessKnowledgeCandidate', key: `${row.id}-assess-1` },
        {
          kind: AgentFeedbackKind.AUTO_APPROVED,
          eventKey: `decision-${row.id}`,
          artifactId: row.id,
        },
      )
    })

    it('手动填写审批人不能伪装成自动审批，缺少采集方式的候选不推断来源', async () => {
      const row = pending({ metadata: { collectionId: ENTRY_ID } })
      await service.decide(row.id, req(APPROVE, AUTO_APPROVE_DECIDED_BY))
      expect(feedback).toHaveBeenCalledTimes(1)
      expect(feedback).toHaveBeenCalledWith(
        { operation: 'assessKnowledgeCandidate', key: `${row.id}-assess-1` },
        { kind: AgentFeedbackKind.APPROVED, eventKey: `decision-${row.id}`, artifactId: row.id },
      )
    })

    it('通过时按建议标题写入知识库，并记录审批结果与条目 id', async () => {
      const row = pending()
      const view = await service.decide(row.id, req(APPROVE, 'alice', '可用'))

      expect(ingest.ingestCandidate).toHaveBeenCalledTimes(1)
      expect(ingest.ingestCandidate).toHaveBeenCalledWith(
        manager,
        expect.objectContaining({
          sourceKey: 'intel:hash-1',
          title: '更好的标题',
          profileId: OWNER_PROFILE_ID,
          metadata: expect.objectContaining({
            contentHash: 'hash-1',
            candidateId: row.id,
            assessment: ASSESSMENT,
            scorecard: expect.objectContaining({ verdict: SCORECARD.verdict, score: 64 }),
          }),
        }),
        EMBEDDING,
      )
      expect(view).toMatchObject({
        status: KnowledgeCandidateStatus.APPROVED,
        entryId: ENTRY_ID,
        decision: { decision: 'approve', decidedBy: 'alice', note: '可用' },
      })
    })

    it('先在事务外生成向量，再在同一事务内锁定候选、写入条目并更新状态', async () => {
      const row = pending()
      await service.decide(row.id, req(APPROVE, 'alice'))

      expect(events).toEqual(['embed', 'begin', 'lock', 'ingest', 'update', 'commit'])
      expect(dataSource.transaction).toHaveBeenCalledTimes(1)
      expect(manager.findOne).toHaveBeenCalledWith(expect.anything(), {
        where: { id: row.id },
        lock: { mode: 'pessimistic_write' },
      })
    })

    it('重复通过幂等返回，不会再次生成向量或入库', async () => {
      const row = pending()
      const request = req(APPROVE, 'alice')
      await service.decide(row.id, request)
      const again = await service.decide(row.id, request)

      expect(again.status).toBe(KnowledgeCandidateStatus.APPROVED)
      expect(ingest.embedCandidate).toHaveBeenCalledTimes(1)
      expect(ingest.ingestCandidate).toHaveBeenCalledTimes(1)
    })

    it('驳回只记录审批结果，不写入知识库', async () => {
      const row = pending()
      const view = await service.decide(row.id, req(REJECT, 'bob'))
      expect(feedback).toHaveBeenCalledTimes(1)
      expect(feedback).toHaveBeenCalledWith(
        { operation: 'assessKnowledgeCandidate', key: `${row.id}-assess-1` },
        { kind: AgentFeedbackKind.REJECTED, eventKey: `decision-${row.id}`, artifactId: row.id },
      )
      expect(ingest.embedCandidate).not.toHaveBeenCalled()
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

    it('没有归属企业的候选不能通过，提示先创建企业画像；仍可驳回', async () => {
      const row = pending({ profileId: null })
      const error: unknown = await service.decide(row.id, req(APPROVE)).catch((e: unknown) => e)
      expect(error).toBeInstanceOf(BusinessException)
      expect((error as BusinessException).errorCode).toBe(ErrorCode.INVALID_STATE)
      expect((error as Error).message).toContain(KNOWLEDGE_PROFILE_REQUIRED_HINT)
      expect(ingest.embedCandidate).not.toHaveBeenCalled()
      expect(dataSource.transaction).not.toHaveBeenCalled()
      expect(candidates.rows.get(row.id)?.status).toBe(KnowledgeCandidateStatus.PENDING)

      await expect(service.decide(row.id, req(REJECT))).resolves.toMatchObject({
        status: KnowledgeCandidateStatus.REJECTED,
        profileId: null,
      })
    })

    it('候选不存在时返回 404', async () => {
      await expect(service.decide('missing', req(REJECT))).rejects.toMatchObject({
        errorCode: ErrorCode.NOT_FOUND,
      })
    })

    it('生成向量失败时不开启事务，候选保持 pending', async () => {
      const row = pending()
      ingest.embedCandidate.mockRejectedValue(new Error('embed failed'))
      await expect(service.decide(row.id, req(APPROVE))).rejects.toThrow('embed failed')
      expect(dataSource.transaction).not.toHaveBeenCalled()
      expect(candidates.rows.get(row.id)!.status).toBe(KnowledgeCandidateStatus.PENDING)
    })

    it('事务内写入失败时不更新候选状态，候选保持 pending', async () => {
      const row = pending()
      ingest.ingestCandidate.mockRejectedValue(new Error('insert failed'))
      await expect(service.decide(row.id, req(APPROVE))).rejects.toThrow('insert failed')
      expect(manager.update).not.toHaveBeenCalled()
      expect(events).not.toContain('commit')
      expect(feedback).not.toHaveBeenCalled()
      expect(candidates.rows.get(row.id)).toMatchObject({
        status: KnowledgeCandidateStatus.PENDING,
        entryId: null,
      })
    })

    it('生成向量后候选内容变化时返回 409，不写入知识库', async () => {
      const row = pending()
      ingest.embedCandidate.mockImplementation(async () => {
        candidates.rows.get(row.id)!.content = '重新评估后的正文'
        return EMBEDDING
      })
      await expectConflict(service.decide(row.id, req(APPROVE)))
      expect(ingest.ingestCandidate).not.toHaveBeenCalled()
      expect(candidates.rows.get(row.id)!.status).toBe(KnowledgeCandidateStatus.PENDING)
    })

    it('读取时尚未待审批、加锁后才进入 pending 时返回 409，不写入知识库', async () => {
      const row = candidates.seed(candidateRow({ assessment: ASSESSMENT }))
      manager.findOne.mockImplementationOnce(async () => ({
        ...candidates.rows.get(row.id)!,
        status: KnowledgeCandidateStatus.PENDING,
      }))
      await expectConflict(service.decide(row.id, req(APPROVE)))
      expect(ingest.embedCandidate).not.toHaveBeenCalled()
      expect(ingest.ingestCandidate).not.toHaveBeenCalled()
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

  it('当前工作空间只能看到本企业候选，排除未归属及其他企业的候选', async () => {
    const other = '00000000-0000-4000-8000-0000000000e9'
    candidates.seed(candidateRow({ sourceKey: 'own' }))
    candidates.seed(candidateRow({ sourceKey: 'shared', profileId: null }))
    const foreign = candidates.seed(candidateRow({ sourceKey: 'other', profileId: other }))
    const scoped = await service.list({ page: 1, pageSize: 10, profileId: OWNER_PROFILE_ID })
    expect(scoped.items.map(item => item.sourceKey)).toEqual(['own'])
    expect(scoped.items.find(item => item.sourceKey === 'own')?.profileId).toBe(OWNER_PROFILE_ID)
    await runInWorkspace(OWNER_PROFILE_ID, async () => {
      expect((await service.list({ page: 1, pageSize: 10 })).total).toBe(1)
      await expect(service.get(foreign.id)).rejects.toMatchObject({
        errorCode: ErrorCode.NOT_FOUND,
      })
      await expect(service.list({ page: 1, pageSize: 10, profileId: other })).rejects.toMatchObject(
        { errorCode: ErrorCode.INVALID_STATE },
      )
    })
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
