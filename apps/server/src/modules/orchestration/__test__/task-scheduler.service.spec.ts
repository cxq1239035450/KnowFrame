/**
 * @file 任务调度服务测试
 * @description 验证状态机推进的幂等性：只在预期状态下推进，重复或过期事件不会重复下发。
 */
import { TaskStatus } from '@knowframe/shared'
import { TaskSchedulerService } from '../scheduler/task-scheduler.service'

const task = (status: TaskStatus, overrides: object = {}) => ({
  id: 'task-1',
  title: '新品视频',
  requirement: '介绍新品',
  keywords: ['新品'],
  status,
  reworkRound: 0,
  deliverable: null,
  ...overrides,
})

describe('TaskSchedulerService', () => {
  let repository: { findOne: jest.Mock; update: jest.Mock }
  let intel: { dispatchCollect: jest.Mock }
  let search: { search: jest.Mock }
  let video: { dispatchProduce: jest.Mock }
  let service: TaskSchedulerService

  beforeEach(() => {
    repository = { findOne: jest.fn(), update: jest.fn().mockResolvedValue({ affected: 1 }) }
    intel = { dispatchCollect: jest.fn() }
    search = { search: jest.fn().mockResolvedValue([{ entryId: 'e1' }]) }
    video = { dispatchProduce: jest.fn() }
    service = new TaskSchedulerService(repository as never, intel as never, search as never, video as never)
  })

  it('启动采集时先推进到 collecting 再下发采集', async () => {
    await service.startCollect({ id: 'task-1', keywords: ['新品'] })
    expect(repository.update).toHaveBeenCalledWith(
      { id: 'task-1', status: TaskStatus.PENDING },
      { status: TaskStatus.COLLECTING },
    )
    expect(intel.dispatchCollect).toHaveBeenCalledWith({ taskId: 'task-1', keywords: ['新品'] })
    expect(repository.update.mock.invocationCallOrder[0]).toBeLessThan(intel.dispatchCollect.mock.invocationCallOrder[0]!)
  })

  it('下发采集失败时标记 failed 并抛出错误', async () => {
    intel.dispatchCollect.mockRejectedValue(new Error('redis down'))
    await expect(service.startCollect({ id: 'task-1', keywords: ['新品'] })).rejects.toThrow('redis down')
    expect(repository.update).toHaveBeenLastCalledWith(
      { id: 'task-1', status: TaskStatus.COLLECTING },
      { status: TaskStatus.FAILED, failureReason: '下发采集失败：redis down' },
    )
  })

  it('采集完成后检索资料、下发首轮制作并进入 producing', async () => {
    repository.findOne.mockResolvedValue(task(TaskStatus.COLLECTING))
    await service.handleCollectCompleted({ taskId: 'task-1', itemCount: 3, newItemCount: 3 })
    expect(video.dispatchProduce).toHaveBeenCalledWith({
      taskId: 'task-1',
      round: 0,
      requirement: '介绍新品',
      materials: [{ entryId: 'e1' }],
      issues: [],
    })
    expect(repository.update).toHaveBeenCalledWith(
      { id: 'task-1', status: TaskStatus.COLLECTING },
      { status: TaskStatus.PRODUCING },
    )
    expect(repository.update.mock.invocationCallOrder[0]).toBeLessThan(video.dispatchProduce.mock.invocationCallOrder[0]!)
  })

  it('首轮制作尚无成片时，重复的采集完成事件会补发首轮制作（由 jobId 去重）', async () => {
    repository.findOne.mockResolvedValue(task(TaskStatus.PRODUCING))
    await service.handleCollectCompleted({ taskId: 'task-1', itemCount: 3, newItemCount: 0 })
    expect(repository.update).not.toHaveBeenCalled()
    expect(video.dispatchProduce).toHaveBeenCalledWith(expect.objectContaining({ taskId: 'task-1', round: 0 }))
  })

  it('任务已进入审核或返工时忽略过期的采集完成事件', async () => {
    for (const stale of [task(TaskStatus.REVIEWING), task(TaskStatus.PRODUCING, { reworkRound: 1 })]) {
      repository.findOne.mockResolvedValue(stale)
      await service.handleCollectCompleted({ taskId: 'task-1', itemCount: 3, newItemCount: 0 })
    }
    expect(video.dispatchProduce).not.toHaveBeenCalled()
    expect(repository.update).not.toHaveBeenCalled()
  })

  it('制作完成只更新轮次匹配的任务，防止过期轮次覆盖最新结果', async () => {
    const deliverable = { videoKey: 'k' }
    await service.handleProduceCompleted({ taskId: 'task-1', round: 2, deliverable: deliverable as never })
    expect(repository.update).toHaveBeenCalledWith(
      { id: 'task-1', status: TaskStatus.PRODUCING, reworkRound: 2 },
      { status: TaskStatus.REVIEWING, deliverable },
    )
  })

  it('返工下发失败时把该轮任务标记 failed 并抛出错误', async () => {
    video.dispatchProduce.mockRejectedValue(new Error('redis down'))
    await expect(service.dispatchRework(task(TaskStatus.PRODUCING), 2, ['字幕错误'])).rejects.toThrow('redis down')
    expect(repository.update).toHaveBeenCalledWith(
      { id: 'task-1', status: TaskStatus.PRODUCING, reworkRound: 2 },
      { status: TaskStatus.FAILED, failureReason: '第 2 轮返工下发失败：redis down' },
    )
  })

  it('采集失败时记录原因并标记 failed', async () => {
    await service.handleCollectFailed({ taskId: 'task-1', reason: 'timeout' })
    expect(repository.update).toHaveBeenCalledWith(
      { id: 'task-1', status: TaskStatus.COLLECTING },
      { status: TaskStatus.FAILED, failureReason: '采集失败：timeout' },
    )
  })
})
