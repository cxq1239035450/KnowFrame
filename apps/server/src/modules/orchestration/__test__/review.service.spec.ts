/**
 * @file 审核服务测试
 * @description 验证通过归档、打回返工、超过返工上限转人工，以及非待审核状态拒绝提交。
 */
import { ErrorCode, ReviewDecision, TaskStatus } from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { TaskEntity } from '../entities/task.entity'
import { ReviewService } from '../review/review.service'

const MAX_REWORK_ROUNDS = 2

const makeTask = (overrides: Partial<TaskEntity> = {}): TaskEntity =>
  ({
    id: 'task-1',
    title: '新品视频',
    requirement: '介绍新品',
    keywords: ['新品'],
    status: TaskStatus.REVIEWING,
    plan: [],
    deliverable: { videoKey: 'k', qc: { score: 100, passed: true, issues: [] } },
    reworkRound: 0,
    failureReason: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  }) as TaskEntity

describe('ReviewService', () => {
  let current: TaskEntity | null
  let manager: { findOne: jest.Mock; create: jest.Mock; save: jest.Mock; update: jest.Mock }
  let scheduler: { dispatchRework: jest.Mock }
  let ingest: { archiveWork: jest.Mock }
  let service: ReviewService
  let transactionDone: jest.Mock

  beforeEach(() => {
    current = makeTask()
    manager = {
      findOne: jest.fn(async () => current),
      create: jest.fn((_entity: unknown, data: object) => data),
      save: jest.fn(async (data: object) => ({ id: 'review-1', createdAt: new Date('2026-01-01T00:00:00Z'), ...data })),
      update: jest.fn(),
    }
    transactionDone = jest.fn()
    const dataSource = {
      transaction: jest.fn(async (fn: (m: typeof manager) => unknown) => {
        const result = await fn(manager)
        transactionDone()
        return result
      }),
    }
    scheduler = { dispatchRework: jest.fn() }
    ingest = { archiveWork: jest.fn() }
    const config = { get: jest.fn(() => MAX_REWORK_ROUNDS) }
    service = new ReviewService(dataSource as never, {} as never, scheduler as never, ingest as never, config as never)
  })

  it('通过：归档作品并完成任务', async () => {
    const review = await service.submit('task-1', { decision: ReviewDecision.APPROVED, comments: '很好', issues: [] })
    expect(review).toMatchObject({ taskId: 'task-1', round: 0, decision: 'approved' })
    expect(ingest.archiveWork).toHaveBeenCalledWith(expect.objectContaining({ taskId: 'task-1', reviewComments: '很好' }))
    expect(manager.update).toHaveBeenCalledWith(TaskEntity, { id: 'task-1' }, { status: TaskStatus.COMPLETED, failureReason: null })
    expect(scheduler.dispatchRework).not.toHaveBeenCalled()
  })

  it('打回：事务提交后才下发下一轮制作，任务回到 producing', async () => {
    await service.submit('task-1', { decision: ReviewDecision.REJECTED, comments: '', issues: ['字幕错误'] })
    expect(scheduler.dispatchRework).toHaveBeenCalledWith(current, 1, ['字幕错误'])
    expect(manager.update).toHaveBeenCalledWith(TaskEntity, { id: 'task-1' }, { status: TaskStatus.PRODUCING, reworkRound: 1 })
    expect(manager.update.mock.invocationCallOrder[0]).toBeLessThan(scheduler.dispatchRework.mock.invocationCallOrder[0]!)
    expect(transactionDone.mock.invocationCallOrder[0]).toBeLessThan(scheduler.dispatchRework.mock.invocationCallOrder[0]!)
    expect(ingest.archiveWork).not.toHaveBeenCalled()
  })

  it('超过返工上限时转人工，不再下发制作', async () => {
    current = makeTask({ reworkRound: MAX_REWORK_ROUNDS })
    await service.submit('task-1', { decision: ReviewDecision.REJECTED, comments: '', issues: ['仍有问题'] })
    expect(scheduler.dispatchRework).not.toHaveBeenCalled()
    expect(manager.update).toHaveBeenCalledWith(
      TaskEntity,
      { id: 'task-1' },
      expect.objectContaining({ status: TaskStatus.NEEDS_MANUAL }),
    )
  })

  it('非待审核状态拒绝提交，且不写入审核记录', async () => {
    current = makeTask({ status: TaskStatus.PRODUCING })
    const error = await service
      .submit('task-1', { decision: ReviewDecision.APPROVED, comments: '', issues: [] })
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(BusinessException)
    expect((error as BusinessException).errorCode).toBe(ErrorCode.INVALID_STATE)
    expect(manager.save).not.toHaveBeenCalled()
  })

  it('任务不存在时返回 NOT_FOUND', async () => {
    current = null
    const error = await service
      .submit('task-x', { decision: ReviewDecision.APPROVED, comments: '', issues: [] })
      .catch((e: unknown) => e)
    expect((error as BusinessException).errorCode).toBe(ErrorCode.NOT_FOUND)
  })
})
