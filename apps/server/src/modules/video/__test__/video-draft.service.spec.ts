/**
 * @file 草稿保存服务测试
 * @description 验证手动保存草稿只在内容变化时推进草稿版本号并记录历史快照，草稿版本或轮次过期、任务执行中时拒绝保存；时间轴改变或任务失败时退回 scripted 并推进轮次；恢复历史版本生成新版本而不删除旧版本，历史只保留最近 50 个。
 */
import { Logger } from '@nestjs/common'
import {
  ErrorCode,
  VIDEO_DRAFT_REVISIONS_KEPT,
  VideoClipGuideMode,
  VideoClipSplitMode,
  VideoDraftSource,
  VideoGenerationStatus,
} from '@knowframe/shared'
import { InMemoryRepository as UniqueRepository } from '@utils/__test__/in-memory.fakes'
import type { VideoDraftRevisionEntity } from '../entities/video-draft-revision.entity'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import { changesDraft, draftRevisionBump } from '../studio/video-draft'
import { VideoDraftService } from '../studio/video-draft.service'
import type { VideoDraftHistoryService } from '../studio/video-draft-history.service'
import { VideoStudioActivityService } from '../studio/video-studio-activity.service'
import { VideoStudioPipelineService } from '../studio/video-studio-pipeline.service'
import { studioJobId, STUDIO_STEP } from '../studio/video-studio.jobs'
import { createDraftHistory, FakeQueue, InMemoryRepository } from './video-studio.fakes'

const baseShot = { startSec: 0, endSec: 10, visual: '耳机特写', caption: '新品上市' }

const scripted: Partial<VideoGenerationEntity> = {
  status: VideoGenerationStatus.SCRIPTED,
  failedStage: null,
  error: null,
  attempt: 1,
  draftRevision: 0,
  durationSec: 10,
  title: '标题',
  script: '脚本',
  shots: [baseShot],
  videoPrompt: 'prompt',
  negativePrompt: '',
  clipAudio: false,
  captionsEnabled: true,
  clipResolution: null,
  clipModel: null,
  clipSplitMode: VideoClipSplitMode.PER_SHOT,
  clipGuideMode: VideoClipGuideMode.REFERENCE,
  edit: null,
}

describe('VideoDraftService', () => {
  let generations: InMemoryRepository<VideoGenerationEntity>
  let revisions: UniqueRepository<VideoDraftRevisionEntity>
  let studioQueue: FakeQueue
  let history: VideoDraftHistoryService
  let service: VideoDraftService

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    generations = new InMemoryRepository<VideoGenerationEntity>()
    revisions = new UniqueRepository<VideoDraftRevisionEntity>({}, [['generationId', 'revision']])
    studioQueue = new FakeQueue()
    history = createDraftHistory(generations, revisions)
    const activity = new VideoStudioActivityService(
      studioQueue as never,
      new FakeQueue() as never,
      new FakeQueue() as never,
    )
    const pipeline = new VideoStudioPipelineService(generations as never, activity, history)
    const query = { get: jest.fn(async (id: string) => generations.rows.get(id)) }
    service = new VideoDraftService(
      generations as never,
      pipeline,
      activity,
      history,
      query as never,
    )
  })

  afterEach(() => jest.restoreAllMocks())

  const seed = (extra: Partial<VideoGenerationEntity> = {}): VideoGenerationEntity =>
    generations.seed({ ...scripted, shots: [{ ...baseShot }], ...extra })

  it('内容变化时版本号加一并记录手动保存快照，不推进轮次也不投递任务', async () => {
    const row = seed()
    // 迁移为已有任务回填的 0 号版本
    await history.record(row.id, VideoDraftSource.SCRIPT)
    await service.save(row.id, { attempt: 1, draftRevision: 0, title: '  新标题 ' })

    expect(row).toMatchObject({
      title: '新标题',
      draftRevision: 1,
      attempt: 1,
      status: VideoGenerationStatus.SCRIPTED,
    })
    const saved = revisions.all().find(item => item.revision === 1)
    expect(saved).toMatchObject({
      generationId: row.id,
      revision: 1,
      source: VideoDraftSource.MANUAL,
      snapshot: expect.objectContaining({ title: '新标题', script: '脚本' }),
    })
    expect(saved?.summary).toContain('标题')
    expect(studioQueue.jobs).toHaveLength(0)
  })

  it('内容没有变化时不产生新版本', async () => {
    const row = seed()
    await service.save(row.id, { attempt: 1, draftRevision: 0, title: '标题', shots: [baseShot] })
    expect(row.draftRevision).toBe(0)
    expect(revisions.all()).toHaveLength(0)
  })

  it('草稿版本号过期时返回 409 DRAFT_REVISION_CONFLICT，轮次过期时拒绝保存', async () => {
    const row = seed({ draftRevision: 3 })
    await expect(
      service.save(row.id, { attempt: 1, draftRevision: 2, title: '覆盖' }),
    ).rejects.toMatchObject({ errorCode: ErrorCode.DRAFT_REVISION_CONFLICT, status: 409 })
    await expect(
      service.save(row.id, { attempt: 0, draftRevision: 3, title: '覆盖' }),
    ).rejects.toThrow('草稿已更新')
    expect(row.title).toBe('标题')
  })

  it('任务执行中时拒绝保存', async () => {
    const row = seed({ status: VideoGenerationStatus.SCRIPTING })
    studioQueue.states.set(studioJobId(row.id, STUDIO_STEP.SCRIPT, 1), 'active')
    await expect(
      service.save(row.id, { attempt: 1, draftRevision: 0, title: '新标题' }),
    ).rejects.toThrow('正在进行中')
    expect(row.draftRevision).toBe(0)
  })

  it('时间轴改变或任务失败时退回 scripted 并推进轮次，使旧轮次回写失效', async () => {
    const split = seed()
    await service.save(split.id, {
      attempt: 1,
      draftRevision: 0,
      shots: [
        { startSec: 0, endSec: 4, visual: '开箱', caption: '开箱' },
        { startSec: 4, endSec: 10, visual: '佩戴', caption: '佩戴' },
      ],
    })
    expect(split).toMatchObject({ attempt: 2, draftRevision: 1, edit: null })
    expect(split.shots).toHaveLength(2)

    const failed = seed({ status: VideoGenerationStatus.FAILED, error: '镜头失败' })
    await service.save(failed.id, { attempt: 1, draftRevision: 0, script: '新脚本' })
    expect(failed).toMatchObject({
      status: VideoGenerationStatus.SCRIPTED,
      attempt: 2,
      error: null,
      draftRevision: 1,
    })
  })

  it('恢复历史版本时复制为新版本，旧版本保留，恢复后需按新草稿版本号提交', async () => {
    const row = seed()
    await service.save(row.id, { attempt: 1, draftRevision: 0, title: '第一版' })
    await service.save(row.id, { attempt: 1, draftRevision: 1, title: '第二版', script: '改稿' })

    await expect(
      service.restore(row.id, 1, { attempt: 1, draftRevision: 1 }),
    ).rejects.toMatchObject({ errorCode: ErrorCode.DRAFT_REVISION_CONFLICT })
    await service.restore(row.id, 1, { attempt: 1, draftRevision: 2 })

    expect(row).toMatchObject({ title: '第一版', script: '脚本', draftRevision: 3 })
    const page = await service.listRevisions(row.id, { page: 1, pageSize: 20 })
    expect(page.items.map(item => [item.revision, item.source])).toEqual([
      [3, VideoDraftSource.RESTORE],
      [2, VideoDraftSource.MANUAL],
      [1, VideoDraftSource.MANUAL],
    ])
    const detail = await service.getRevision(row.id, 2)
    expect(detail.snapshot).toMatchObject({ title: '第二版', script: '改稿' })
    await expect(service.getRevision(row.id, 9)).rejects.toThrow('草稿版本')
  })

  it(`历史版本只保留最近 ${VIDEO_DRAFT_REVISIONS_KEPT} 个`, async () => {
    const row = seed()
    const total = VIDEO_DRAFT_REVISIONS_KEPT + 2
    for (let revision = 0; revision < total; revision += 1)
      await service.save(row.id, { attempt: 1, draftRevision: revision, title: `第${revision}版` })

    const page = await service.listRevisions(row.id, { page: 1, pageSize: 100 })
    expect(page.total).toBe(VIDEO_DRAFT_REVISIONS_KEPT)
    expect(page.items.at(0)?.revision).toBe(total)
    expect(page.items.at(-1)?.revision).toBe(total - VIDEO_DRAFT_REVISIONS_KEPT + 1)
  })

  it('同一版本号重复记录时只保留第一份快照', async () => {
    const row = seed({ draftRevision: 4 })
    await history.record(row.id, VideoDraftSource.MATERIAL)
    row.title = '后来的修改'
    await history.record(row.id, VideoDraftSource.CHARACTER)
    expect(revisions.all()).toHaveLength(1)
    expect(revisions.all()[0]).toMatchObject({
      source: VideoDraftSource.MATERIAL,
      snapshot: expect.objectContaining({ title: '标题' }),
    })
  })
})

describe('video-draft 纯函数', () => {
  const current = scripted as VideoGenerationEntity

  it('jsonb 读回后键顺序不同不算改动', () => {
    const reordered = { caption: '新品上市', visual: '耳机特写', endSec: 10, startSec: 0 }
    expect(changesDraft(current, { shots: [reordered] })).toBe(false)
    expect(draftRevisionBump(current, { shots: [reordered] })).toEqual({})
  })

  it('任一草稿字段变化时返回版本号自增表达式，非草稿字段不影响', () => {
    expect(draftRevisionBump(current, { videoPrompt: 'new' }).draftRevision?.()).toBe(
      '"draft_revision" + 1',
    )
    expect(changesDraft(current, { clipAudio: true })).toBe(true)
    expect(changesDraft(current, { publishCopy: '文案' } as never)).toBe(false)
  })
})
