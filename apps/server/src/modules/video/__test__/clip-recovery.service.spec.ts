/**
 * @file 镜头中断巡检测试
 * @description 验证企业隔离、运行中任务跳过、只核对原有请求及含新费用时停止自动恢复。
 */
import { currentWorkspaceId } from '@common/workspace/workspace-context'
import { ClipRecoveryService } from '../clips/clip-recovery.service'
const workspaceId = '11111111-1111-4111-8111-111111111111'
const record = { id: 'generation', attempt: 5 }
function setup(state = 'failed', owner = workspaceId, action = 'resume') {
  const workspaces = { listIds: jest.fn().mockResolvedValue([workspaceId]) }
  const generations = {
    find: jest
      .fn()
      .mockImplementation(async () => (currentWorkspaceId() === workspaceId ? [record] : [])),
  }
  const queue = {
    getJob: jest.fn().mockResolvedValue({
      data: { workspaceId: owner, operation: 'clips' },
      getState: async () => state,
    }),
  }
  const studio = {
    previewClips: jest.fn().mockResolvedValue({
      items: [
        { action: 'reuse', clipId: 'a' },
        { action, clipId: 'b' },
      ],
    }),
    render: jest.fn(),
  }
  const service = new ClipRecoveryService(
    workspaces as never,
    generations as never,
    queue as never,
    studio as never,
  )
  return { service, studio }
}
describe('中断巡检', () => {
  it('仅核对同一空间的存量提交', async () => {
    const { service, studio } = setup()
    await service.sweep()
    expect(studio.render).toHaveBeenCalledWith(
      'generation',
      { attempt: 5, approvedNewShotIndices: [], regenerateClipIds: [] },
      true,
    )
  })
  it.each([
    ['active', workspaceId, 'resume'],
    ['failed', 'another', 'resume'],
    ['failed', workspaceId, 'create'],
    ['failed', workspaceId, 'redo'],
    ['failed', workspaceId, 'failed'],
  ])('跳过 %s %s %s', async (state, owner, action) => {
    const { service, studio } = setup(state, owner, action)
    await service.sweep()
    expect(studio.render).not.toHaveBeenCalled()
  })
  it('支持恢复自动合成任务并在连续自动恢复达到上限后熔断', async () => {
    let currentAttempt = 5
    const workspaces = { listIds: jest.fn().mockResolvedValue([workspaceId]) }
    const generations = {
      find: jest.fn().mockImplementation(async () => [{ id: 'gen-auto', attempt: currentAttempt }]),
    }
    const queue = {
      getJob: jest.fn().mockResolvedValue({
        data: { workspaceId, autoEdit: { music: true } },
        getState: async () => 'failed',
      }),
    }
    const studio = {
      previewClips: jest.fn().mockResolvedValue({
        items: [{ action: 'resume', clipId: 'clip-1' }],
      }),
      render: jest.fn().mockImplementation(async () => {
        currentAttempt += 1
      }),
    }
    const service = new ClipRecoveryService(
      workspaces as never,
      generations as never,
      queue as never,
      studio as never,
    )
    await service.sweep()
    expect(studio.render).toHaveBeenNthCalledWith(
      1,
      'gen-auto',
      { attempt: 5, autoEdit: { music: true }, approvedNewShotIndices: [], regenerateClipIds: [] },
      false,
    )
    await service.sweep()
    await service.sweep()
    expect(studio.render).toHaveBeenCalledTimes(2)
  })
})
