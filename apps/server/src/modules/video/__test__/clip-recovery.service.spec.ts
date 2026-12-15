/**
 * @file 镜头中断巡检测试
 * @description 验证企业隔离、运行中任务跳过、只核对原有请求及含新费用时按轮次结束渲染，以及不论生成任务状态取回无人跟进的执行中镜头。
 */
import { currentWorkspaceId } from '@common/workspace/workspace-context'
import { ClipRecoveryService } from '../clips/clip-recovery.service'
const workspaceId = '11111111-1111-4111-8111-111111111111'
const record = { id: 'generation', attempt: 5 }
function setup(state = 'failed', owner = workspaceId, action = 'resume') {
  const workspaces = { listIds: jest.fn().mockResolvedValue([workspaceId]) }
  const current = { ...record, status: 'rendering' }
  const generations = {
    update: jest.fn(async (where: typeof current, patch: Partial<typeof current>) => {
      if (
        where.id !== current.id ||
        where.status !== current.status ||
        where.attempt !== current.attempt
      )
        return { affected: 0 }
      Object.assign(current, patch)
      return { affected: 1 }
    }),
    find: jest
      .fn()
      .mockImplementation(async () =>
        currentWorkspaceId() === workspaceId && current.status === 'rendering'
          ? [{ ...current }]
          : [],
      ),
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
    { find: jest.fn().mockResolvedValue([]) } as never,
    { settleOrphan: jest.fn() } as never,
  )
  return { service, studio, current, generations }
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
  it.each(['create', 'redo'])('%s 仅结束预览对应轮次并提示重新确认', async action => {
    const { service, studio, current } = setup('failed', workspaceId, action)
    await service.sweep()
    expect(current).toMatchObject({
      status: 'failed',
      failedStage: 'video',
      error: '计划有需要新增提交的镜头，请重新确认后渲染',
    })
    await service.sweep()
    expect(studio.previewClips).toHaveBeenCalledTimes(1)
    expect(studio.render).not.toHaveBeenCalled()
  })

  it('预览后轮次已变化时保留新的渲染轮次', async () => {
    const { service, studio, current, generations } = setup()
    studio.previewClips.mockImplementationOnce(async () => {
      current.attempt++
      return { items: [{ action: 'create' }] }
    })
    await service.sweep()
    expect(generations.update).toHaveBeenCalledTimes(1)
    expect(current).toEqual({ ...record, attempt: 6, status: 'rendering' })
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
      { find: jest.fn().mockResolvedValue([]) } as never,
      { settleOrphan: jest.fn() } as never,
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
  describe('取回中断的执行中镜头', () => {
    const orphan = { id: 'clip-orphan', generationId: 'gen-orphan' }
    function orphanSetup(status: string, jobState?: string) {
      const workspaces = { listIds: jest.fn().mockResolvedValue([workspaceId]) }
      const generations = {
        find: jest.fn().mockResolvedValue([]),
        findOne: jest.fn().mockResolvedValue({ id: 'gen-orphan', attempt: 7, status }),
      }
      const queue = {
        getJob: jest
          .fn()
          .mockResolvedValue(
            jobState ? { data: { workspaceId }, getState: async () => jobState } : undefined,
          ),
      }
      const clips = { find: jest.fn().mockResolvedValue([orphan]) }
      const clipJobs = { settleOrphan: jest.fn().mockResolvedValue('succeeded') }
      const service = new ClipRecoveryService(
        workspaces as never,
        generations as never,
        queue as never,
        { previewClips: jest.fn(), render: jest.fn() } as never,
        clips as never,
        clipJobs as never,
      )
      return { service, clips, clipJobs }
    }
    it.each(['scripted', 'failed', 'clips_ready'])(
      '生成任务为 %s 时仍按原任务查单取回',
      async status => {
        const { service, clips, clipJobs } = orphanSetup(status)
        await service.sweep()
        expect(clips.find).toHaveBeenCalledTimes(1)
        expect(clipJobs.settleOrphan).toHaveBeenCalledWith(orphan)
      },
    )
    it('渲染任务仍在执行时不插手', async () => {
      const { service, clipJobs } = orphanSetup('rendering', 'active')
      await service.sweep()
      expect(clipJobs.settleOrphan).not.toHaveBeenCalled()
    })
    it('渲染中但队列任务已失效时取回', async () => {
      const { service, clipJobs } = orphanSetup('rendering', 'failed')
      await service.sweep()
      expect(clipJobs.settleOrphan).toHaveBeenCalledTimes(1)
    })
  })
})
