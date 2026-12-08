/**
 * @file 视频生成任务服务测试
 * @description 验证创建时的素材校验、参考图片存储、行业关联与首个脚本任务的投递，修改发布文案与 Hashtag 的前置条件与并发保护，执行中禁止重复提交、中断后允许重新提交、并发提交冲突、渲染前置条件与脚本修改（改动脚本时提交 bot 校验）、手动重新校验的前置条件，以及投递失败时标记 failed。
 */
import { Logger } from '@nestjs/common'
import { ErrorCode, VideoGenerationStatus } from '@knowframe/shared'
import { JobName } from '@enums/queue.enum'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { MockPublisherAdapter } from '@integrations/publisher/adapters/mock.adapter'
import { MockReviewerAdapter } from '@integrations/reviewer/adapters/mock.adapter'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import { MockVideoRenderer } from '../media/mock.renderer'
import { VideoGenerationService } from '../studio/video-generation.service'
import { VideoScriptReviewService } from '../studio/video-script-review.service'
import { FakeQueue, fakeConfig, InMemoryRepository, PNG_BYTES } from './video-studio.fakes'

const input = {
  inputText: '新品耳机',
  durationSec: 10,
  aspectRatio: '9:16' as const,
  placement: 'tiktok-feed' as const,
  market: 'global' as const,
  outputLanguage: 'en' as const,
}

const scripted: Partial<VideoGenerationEntity> = {
  ...input,
  status: VideoGenerationStatus.SCRIPTED,
  failedStage: null,
  error: null,
  imageKey: null,
  imageContentType: null,
  title: '标题',
  imageDescription: '',
  script: '脚本',
  shots: [{ startSec: 0, endSec: 10, visual: 'v', caption: 'c' }],
  videoPrompt: 'prompt',
  negativePrompt: '',
  topicId: null,
  publishCopy: '旧文案',
  hashtags: ['#old'],
  creativeBasis: null,
  scriptEngine: 'mock',
  renderEngine: null,
  renderId: null,
  attempt: 1,
  autoRevisionCount: 0,
  citations: [],
  personaCitation: null,
  trendCitation: null,
  scriptReviewStatus: null,
  scriptReviewScorecard: null,
  scriptReviewError: null,
  scriptReviewAttempt: 0,
  scriptReviewUpdatedAt: null,
}

describe('VideoGenerationService', () => {
  let repository: InMemoryRepository<VideoGenerationEntity>
  let queue: FakeQueue
  let reviewQueue: FakeQueue
  let storage: MockStorageAdapter
  let service: VideoGenerationService

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    repository = new InMemoryRepository<VideoGenerationEntity>()
    queue = new FakeQueue()
    reviewQueue = new FakeQueue()
    storage = new MockStorageAdapter()
    const scriptReview = new VideoScriptReviewService(
      repository as never,
      reviewQueue as never,
      new MockReviewerAdapter(),
      fakeConfig({}),
      queue as never,
    )
    service = new VideoGenerationService(
      repository as never,
      queue as never,
      storage,
      new MockAgentAdapter(),
      new MockVideoRenderer(),
      scriptReview,
      new MockPublisherAdapter({ delayMs: 0, failureRate: 0 }),
    )
  })

  afterEach(() => jest.restoreAllMocks())

  it('只有文案时创建任务，推进到 scripting 后投递 attempt=1 的脚本任务', async () => {
    const generation = await service.create(input)

    expect(generation).toMatchObject({
      status: VideoGenerationStatus.SCRIPTING,
      attempt: 1,
      running: true,
      interrupted: false,
      imageUrl: null,
      inputText: '新品耳机',
      citations: [],
      scriptReview: { status: 'pending', scorecard: null, running: false, updatedAt: null },
    })
    expect(queue.add).toHaveBeenCalledWith(
      JobName.STUDIO_SCRIPT,
      { generationId: generation.id, attempt: 1 },
      expect.objectContaining({ jobId: `${generation.id}-script-1`, attempts: 1 }),
    )
  })

  it('创建时保存关联的行业，发布文案与创作依据初始为空', async () => {
    const topicId = '44444444-4444-4444-8444-444444444444'
    const generation = await service.create({ ...input, topicId })
    expect(generation).toMatchObject({
      topicId,
      publishCopy: null,
      hashtags: [],
      creativeBasis: null,
      personaCitation: null,
      trendCitation: null,
    })
    expect((await service.create(input)).topicId).toBeNull()
  })

  it('修改发布文案与 Hashtag：只改提交的字段，不改变 attempt 也不投递任务', async () => {
    const row = repository.seed(scripted)
    const updated = await service.updatePublishCopy(row.id, { publishCopy: '  新文案 ' })
    expect(updated).toMatchObject({ publishCopy: '新文案', hashtags: ['#old'], attempt: 1 })
    const cleared = await service.updatePublishCopy(row.id, { publishCopy: '', hashtags: ['#a'] })
    expect(cleared).toMatchObject({ publishCopy: null, hashtags: ['#a'] })
    expect(queue.add).not.toHaveBeenCalled()
    expect(reviewQueue.add).not.toHaveBeenCalled()
  })

  it('修改发布文案：没有脚本、正在写新脚本或被并发提交时返回 INVALID_STATE', async () => {
    const conflict = { errorCode: ErrorCode.INVALID_STATE }
    const empty = repository.seed({ ...scripted, script: null })
    await expect(service.updatePublishCopy(empty.id, { publishCopy: 'x' })).rejects.toMatchObject(
      conflict,
    )

    const writing = repository.seed({ ...scripted, status: VideoGenerationStatus.SCRIPTING })
    queue.states.set(`${writing.id}-script-1`, 'active')
    await expect(service.updatePublishCopy(writing.id, { publishCopy: 'x' })).rejects.toMatchObject(
      conflict,
    )

    const row = repository.seed(scripted)
    jest.spyOn(repository, 'update').mockResolvedValueOnce({ affected: 0 })
    await expect(service.updatePublishCopy(row.id, { publishCopy: 'x' })).rejects.toMatchObject(
      conflict,
    )
    expect(repository.rows.get(row.id)?.publishCopy).toBe('旧文案')
  })

  it('上传参考图片时按签名识别类型并存储到生成任务目录', async () => {
    const generation = await service.create(
      { ...input, inputText: undefined },
      { buffer: PNG_BYTES, size: PNG_BYTES.length },
    )
    const key = `video-studio/generations/${generation.id}/input.png`
    expect(await storage.get(key)).toEqual(PNG_BYTES)
    expect(generation.imageUrl).toBe(`/api/v1/video-generations/${generation.id}/image`)
    expect(await service.getImage(generation.id)).toEqual({
      body: PNG_BYTES,
      contentType: 'image/png',
    })
  })

  it('文案和图片都没有、图片格式不支持或超过上限时返回 VALIDATION_FAILED', async () => {
    const failed = { errorCode: ErrorCode.VALIDATION_FAILED }
    await expect(service.create({ ...input, inputText: undefined })).rejects.toMatchObject(failed)
    await expect(
      service.create(input, { buffer: Buffer.from('not an image'), size: 12 }),
    ).rejects.toMatchObject(failed)
    await expect(
      service.create(input, { buffer: PNG_BYTES, size: 5 * 1024 * 1024 }),
    ).rejects.toMatchObject(failed)
    expect(repository.rows.size).toBe(0)
    expect(queue.add).not.toHaveBeenCalled()
  })

  it('脚本任务仍在队列中时重新生成返回 INVALID_STATE', async () => {
    const generation = await service.create(input)
    await expect(service.regenerateScript(generation.id, {})).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
      status: 409,
    })
    expect(queue.add).toHaveBeenCalledTimes(1)
  })

  it('队列中已没有对应任务时视为中断，允许带修改意见重新提交', async () => {
    const generation = await service.create(input)
    queue.states.delete(`${generation.id}-script-1`)

    expect(await service.get(generation.id)).toMatchObject({ running: false, interrupted: true })
    const resubmitted = await service.regenerateScript(generation.id, { revisionNote: '更快' })

    expect(resubmitted).toMatchObject({ attempt: 2, running: true })
    expect(queue.add).toHaveBeenLastCalledWith(
      JobName.STUDIO_SCRIPT,
      { generationId: generation.id, attempt: 2, revisionNote: '更快' },
      expect.objectContaining({ jobId: `${generation.id}-script-2` }),
    )
  })

  it('读取后被其他请求抢先提交（attempt 已变化）时返回 INVALID_STATE 且不投递', async () => {
    const row = repository.seed(scripted)
    jest.spyOn(repository, 'update').mockResolvedValueOnce({ affected: 0 })
    await expect(service.regenerateScript(row.id, {})).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
    })
    expect(queue.add).not.toHaveBeenCalled()
  })

  it('还没有脚本时提交渲染返回 INVALID_STATE', async () => {
    const row = repository.seed({ ...scripted, status: VideoGenerationStatus.FAILED, script: null })
    await expect(service.render(row.id, {})).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
    })
  })

  it('提交渲染时保存规整后的脚本修改并投递渲染任务', async () => {
    const row = repository.seed(scripted)
    const generation = await service.render(row.id, {
      title: '  新标题 ',
      shots: [{ startSec: 0, endSec: 3, visual: '特写', caption: '你好' }],
    })

    expect(generation).toMatchObject({
      status: VideoGenerationStatus.RENDERING,
      attempt: 2,
      title: '新标题',
      shots: [{ startSec: 0, endSec: 10, visual: '特写', caption: '你好' }],
    })
    expect(queue.add).toHaveBeenCalledWith(
      JobName.STUDIO_RENDER,
      { generationId: row.id, attempt: 2 },
      expect.objectContaining({ jobId: `${row.id}-render-2` }),
    )
  })

  it('提交渲染时修改了脚本会同时提交脚本校验，没有改动时不提交', async () => {
    const row = repository.seed(scripted)
    await service.render(row.id, { title: '标题', script: '脚本' })
    expect(reviewQueue.add).not.toHaveBeenCalled()

    queue.states.clear()
    const generation = await service.render(row.id, { script: '新脚本' })
    expect(reviewQueue.add).toHaveBeenCalledWith(
      JobName.STUDIO_SCRIPT_REVIEW,
      { generationId: row.id, reviewAttempt: 1 },
      expect.objectContaining({ jobId: `${row.id}-script-review-1`, attempts: 2 }),
    )
    expect(generation.scriptReview).toMatchObject({ status: 'pending', running: true })
  })

  it('重新校验脚本：没有脚本、正在写新脚本或校验执行中时返回 INVALID_STATE', async () => {
    const empty = repository.seed({ ...scripted, script: null })
    await expect(service.requestScriptReview(empty.id)).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
    })

    const row = repository.seed(scripted)
    const reviewed = await service.requestScriptReview(row.id)
    expect(reviewed.scriptReview).toMatchObject({ status: 'pending', running: true })
    await expect(service.requestScriptReview(row.id)).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
    })

    // 队列任务已不存在（中断）时允许重新提交，次数递增
    reviewQueue.states.clear()
    await service.requestScriptReview(row.id)
    expect(reviewQueue.add).toHaveBeenLastCalledWith(
      JobName.STUDIO_SCRIPT_REVIEW,
      { generationId: row.id, reviewAttempt: 2 },
      expect.objectContaining({ jobId: `${row.id}-script-review-2` }),
    )

    const writing = repository.seed({ ...scripted, status: VideoGenerationStatus.SCRIPTING })
    queue.states.set(`${writing.id}-script-1`, 'active')
    await expect(service.requestScriptReview(writing.id)).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
    })
  })

  it('投递校验任务失败时把脚本校验标记为 failed', async () => {
    const row = repository.seed(scripted)
    reviewQueue.add.mockRejectedValueOnce(new Error('redis down'))
    await expect(service.requestScriptReview(row.id)).rejects.toThrow('redis down')
    expect(repository.rows.get(row.id)).toMatchObject({
      scriptReviewStatus: 'failed',
      scriptReviewError: '下发校验任务失败：redis down',
      scriptReviewAttempt: 1,
    })
  })

  it('投递失败时把生成任务标记为 failed 并抛出错误', async () => {
    const row = repository.seed(scripted)
    queue.add.mockRejectedValueOnce(new Error('redis down'))
    await expect(service.render(row.id, {})).rejects.toThrow('redis down')
    expect(repository.rows.get(row.id)).toMatchObject({
      status: VideoGenerationStatus.FAILED,
      failedStage: 'video',
      error: '下发任务失败：redis down',
    })
  })

  it('不存在的生成任务返回 NOT_FOUND，列表按创建时间倒序', async () => {
    await expect(service.get('00000000-0000-4000-8000-000000000000')).rejects.toMatchObject({
      errorCode: ErrorCode.NOT_FOUND,
    })
    const first = repository.seed(scripted)
    const second = repository.seed(scripted)
    const page = await service.list({ page: 1, pageSize: 20 })
    expect(page.total).toBe(2)
    expect(page.items.map(item => item.id)).toEqual([second.id, first.id])
  })

  it('运行信息返回当前的脚本、渲染与发布引擎', () => {
    expect(service.meta()).toEqual({
      scriptEngine: { id: 'mock', label: expect.any(String) },
      renderEngine: { id: 'mock', label: expect.any(String) },
      publisherEngine: { id: 'mock', label: expect.any(String) },
    })
  })
})
