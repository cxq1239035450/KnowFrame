/**
 * @file 视频工作室流水线推进服务测试
 * @description 验证推进步骤时条件更新状态与 attempt 并按确定性 jobId 投递，过期 attempt 不投递，投递失败把任务标记为该步骤的失败阶段。
 */
import { Logger } from '@nestjs/common'
import { VideoGenerationStatus } from '@knowframe/shared'
import { JobName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import { STUDIO_STEP } from '../studio/video-studio.jobs'
import { VideoStudioActivityService } from '../studio/video-studio-activity.service'
import { VideoStudioPipelineService } from '../studio/video-studio-pipeline.service'
import { createDraftHistory, FakeQueue, InMemoryRepository } from './video-studio.fakes'

describe('VideoStudioPipelineService', () => {
  let repository: InMemoryRepository<VideoGenerationEntity>
  let queue: FakeQueue
  let clipQueue: FakeQueue
  let pipeline: VideoStudioPipelineService

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    repository = new InMemoryRepository<VideoGenerationEntity>()
    queue = new FakeQueue()
    clipQueue = new FakeQueue()
    pipeline = new VideoStudioPipelineService(
      repository as never,
      new VideoStudioActivityService(queue as never, clipQueue as never, new FakeQueue() as never),
      createDraftHistory(repository),
    )
  })

  afterEach(() => jest.restoreAllMocks())

  const seed = (): VideoGenerationEntity =>
    repository.seed({
      status: VideoGenerationStatus.SCRIPTED,
      attempt: 1,
      scriptReviewAttempt: 0,
      scriptReviewStatus: null,
      productViewRound: 1,
      failedStage: null,
      error: null,
    })

  it('推进状态与 attempt 后按确定性 jobId 投递任务', async () => {
    const row = seed()
    await pipeline.submit({ ...row }, STUDIO_STEP.SCRIPT, {})

    expect(repository.rows.get(row.id)).toMatchObject({
      status: VideoGenerationStatus.SCRIPTING,
      attempt: 2,
    })
    expect(queue.add).toHaveBeenCalledWith(
      JobName.STUDIO_SCRIPT,
      expect.objectContaining({ generationId: row.id, attempt: 2 }),
      expect.objectContaining({ jobId: `${row.id}-script-2`, attempts: 1 }),
    )
  })

  it('attempt 已过期时拒绝提交且不投递', async () => {
    const row = seed()
    await expect(
      pipeline.submit({ ...row, attempt: 0 }, STUDIO_STEP.SCRIPT, {}),
    ).rejects.toBeInstanceOf(BusinessException)

    expect(repository.rows.get(row.id)).toMatchObject({
      status: VideoGenerationStatus.SCRIPTED,
      attempt: 1,
    })
    expect(queue.add).not.toHaveBeenCalled()
  })

  it('投递失败时把任务标记为该步骤的失败阶段', async () => {
    const row = seed()
    clipQueue.add.mockRejectedValueOnce(new Error('redis down'))

    await expect(pipeline.submit({ ...row }, STUDIO_STEP.RENDER, {})).rejects.toThrow('redis down')
    expect(repository.rows.get(row.id)).toMatchObject({
      status: VideoGenerationStatus.FAILED,
      failedStage: 'video',
      attempt: 2,
    })
    expect(repository.rows.get(row.id)?.error).toContain('redis down')
  })
})
