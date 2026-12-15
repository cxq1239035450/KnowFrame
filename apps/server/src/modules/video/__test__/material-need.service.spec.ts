/**
 * @file 素材拓展需求服务测试
 * @description 用内存仓储与队列替身验证素材拓展需求清单：请 Agent 分析时的前置条件、版本号与确定性 jobId，保存待确认需求时拒绝需实拍与不存在的目标镜头、拒绝修改生成中的项、限制条数并替换待确认项，确认生成时检查任务空闲、目标镜头与参考图上限后逐项排队，删除限制，以及队列任务已结束但仍停在排队中的项被标记失败。
 */
import { Logger } from '@nestjs/common'
import {
  VIDEO_MAX_MATERIAL_NEEDS,
  VIDEO_MAX_REFERENCE_IMAGES,
  VideoGenerationStatus,
  VideoMaterialNeedOrigin,
  VideoMaterialNeedStatus,
  VideoReferenceRole,
  type VideoShot,
} from '@knowframe/shared'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { VideoMaterialNeedEntity } from '../entities/video-material-need.entity'
import type { VideoReferenceImageEntity } from '../entities/video-reference-image.entity'
import { MaterialNeedService } from '../materials/material-need.service'
import { VideoStudioActivityService } from '../studio/video-studio-activity.service'
import { FakeQueue, InMemoryRepository } from './video-studio.fakes'

const shot = (visual: string): VideoShot => ({ startSec: 0, endSec: 3, visual, caption: '' })

const draft = (name: string, shotIndexes = [0]) => ({
  shotIndexes,
  purpose: `${name}的氛围`,
  prompt: `${name}，暖色灯光`,
  name,
})

describe('MaterialNeedService', () => {
  let generations: InMemoryRepository<VideoGenerationEntity>
  let needs: InMemoryRepository<VideoMaterialNeedEntity>
  let images: InMemoryRepository<VideoReferenceImageEntity>
  let proposalQueue: FakeQueue
  let imageQueue: FakeQueue
  let clipQueue: FakeQueue
  let service: MaterialNeedService
  let generation: VideoGenerationEntity

  const seedNeed = (overrides: Partial<VideoMaterialNeedEntity> = {}): VideoMaterialNeedEntity =>
    needs.seed({
      generationId: generation.id,
      position: needs.rows.size,
      ...draft(`素材${needs.rows.size + 1}`),
      origin: VideoMaterialNeedOrigin.AGENT,
      status: VideoMaterialNeedStatus.DRAFT,
      attempt: 0,
      imageId: null,
      engine: null,
      error: null,
      note: null,
      ...overrides,
    })

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    generations = new InMemoryRepository<VideoGenerationEntity>()
    needs = new InMemoryRepository<VideoMaterialNeedEntity>()
    images = new InMemoryRepository<VideoReferenceImageEntity>()
    proposalQueue = new FakeQueue()
    imageQueue = new FakeQueue()
    clipQueue = new FakeQueue()
    service = new MaterialNeedService(
      generations as never,
      needs as never,
      images as never,
      new InMemoryRepository() as never,
      proposalQueue as never,
      imageQueue as never,
      new VideoStudioActivityService(
        new FakeQueue() as never,
        clipQueue as never,
        new FakeQueue() as never,
      ),
    )
    generation = generations.seed({
      status: VideoGenerationStatus.SCRIPTED,
      attempt: 1,
      shots: [shot('城市夜景'), shot('【需实拍素材】工厂车间'), shot('办公桌')],
      materialProposalRound: 0,
      materialProposalError: '上次失败',
    })
  })

  afterEach(() => jest.restoreAllMocks())

  describe('propose', () => {
    it('脚本未完成或没有分镜时拒绝', async () => {
      generation.status = VideoGenerationStatus.SCRIPTING
      await expect(service.propose(generation.id, {})).rejects.toThrow('脚本生成中')
      generation.status = VideoGenerationStatus.SCRIPTED
      generation.shots = []
      await expect(service.propose(generation.id, {})).rejects.toThrow('请先生成脚本')
      expect(proposalQueue.jobs).toHaveLength(0)
    })

    it('版本号加 1、清除失败原因后按确定性 jobId 投递，分析中不能再次提交', async () => {
      const set = await service.propose(generation.id, { note: '偏暖色' })
      expect(set).toMatchObject({ proposing: true, proposalError: null, items: [] })
      expect(proposalQueue.jobs).toEqual([
        {
          name: 'material-needs-propose',
          data: { generationId: generation.id, round: 1, note: '偏暖色' },
          opts: expect.objectContaining({
            jobId: `${generation.id}-materials-propose-1`,
            attempts: 1,
          }),
        },
      ])
      await expect(service.propose(generation.id, {})).rejects.toThrow('正在分析')
      proposalQueue.states.set(`${generation.id}-materials-propose-1`, 'completed')
      await service.propose(generation.id, {})
      expect(proposalQueue.jobs[1]?.opts.jobId).toBe(`${generation.id}-materials-propose-2`)
    })

    it('投递失败时记录原因并抛出', async () => {
      proposalQueue.add.mockRejectedValueOnce(new Error('redis down'))
      await expect(service.propose(generation.id, {})).rejects.toThrow('redis down')
      expect(generation.materialProposalError).toBe('下发任务失败：redis down')
    })
  })

  describe('save', () => {
    it('新增为手动待确认项，修改失败项退回待确认，未列出的待确认项删除', async () => {
      const failed = seedNeed({ status: VideoMaterialNeedStatus.FAILED, error: '超时' })
      const dropped = seedNeed()
      const completed = seedNeed({ status: VideoMaterialNeedStatus.COMPLETED })
      const set = await service.save(generation.id, {
        items: [{ ...draft('夜景改', [0, 2]), id: failed.id }, draft('桌面')],
      })
      expect(needs.rows.has(dropped.id)).toBe(false)
      expect(needs.rows.has(completed.id)).toBe(true)
      expect(needs.rows.get(failed.id)).toMatchObject({
        name: '夜景改',
        shotIndexes: [0, 2],
        status: VideoMaterialNeedStatus.DRAFT,
        error: null,
      })
      expect(set.items.map(item => [item.name, item.origin])).toEqual([
        [completed.name, VideoMaterialNeedOrigin.AGENT],
        ['夜景改', VideoMaterialNeedOrigin.AGENT],
        ['桌面', VideoMaterialNeedOrigin.MANUAL],
      ])
    })

    it('目标镜头需实拍或不存在时拒绝', async () => {
      await expect(service.save(generation.id, { items: [draft('车间', [1])] })).rejects.toThrow(
        '需实拍素材',
      )
      await expect(service.save(generation.id, { items: [draft('远景', [9])] })).rejects.toThrow(
        '镜头 10 不存在',
      )
      expect(needs.rows.size).toBe(0)
    })

    it('不能修改生成中的项，未完成的需求不超过上限，名称不能与生成中的项重复', async () => {
      const queued = seedNeed({ status: VideoMaterialNeedStatus.QUEUED, name: '排队' })
      await expect(
        service.save(generation.id, { items: [{ ...draft('改'), id: queued.id }] }),
      ).rejects.toThrow('已开始生成')
      await expect(service.save(generation.id, { items: [draft('排队')] })).rejects.toThrow('重复')
      const items = Array.from({ length: VIDEO_MAX_MATERIAL_NEEDS }, (_, i) => draft(`项${i}`))
      await expect(service.save(generation.id, { items })).rejects.toThrow('最多')
    })
  })

  describe('generate', () => {
    it('逐项推进为排队并投递，生成次数加 1', async () => {
      const a = seedNeed()
      const b = seedNeed({ status: VideoMaterialNeedStatus.FAILED, attempt: 1, error: 'x' })
      const set = await service.generate(generation.id, { ids: [a.id, b.id] })
      expect(set.items.map(item => [item.status, item.attempt, item.error])).toEqual([
        [VideoMaterialNeedStatus.QUEUED, 1, null],
        [VideoMaterialNeedStatus.QUEUED, 2, null],
      ])
      expect(imageQueue.jobs.map(job => job.opts.jobId)).toEqual([
        `${a.id}-image-1`,
        `${b.id}-image-2`,
      ])
      expect(imageQueue.jobs[0]).toMatchObject({
        name: 'material-image-generate',
        data: { generationId: generation.id, needId: a.id, attempt: 1 },
        opts: { attempts: 1 },
      })
      await expect(service.generate(generation.id, { ids: [a.id] })).rejects.toThrow(
        '只能生成待确认或失败',
      )
    })

    it('目标镜头已改为需实拍、任务执行中或参考图将超过上限时拒绝', async () => {
      const live = seedNeed({ shotIndexes: [1] })
      await expect(service.generate(generation.id, { ids: [live.id] })).rejects.toThrow(
        '需实拍素材',
      )
      const ok = seedNeed()
      for (let i = 0; i < VIDEO_MAX_REFERENCE_IMAGES; i++)
        images.seed({ generationId: generation.id, role: VideoReferenceRole.REFERENCE })
      await expect(service.generate(generation.id, { ids: [ok.id] })).rejects.toThrow('参考图最多')
      generation.status = VideoGenerationStatus.RENDERING
      clipQueue.states.set(`${generation.id}-render-1`, 'active')
      await expect(service.generate(generation.id, { ids: [ok.id] })).rejects.toThrow('正在进行')
      expect(imageQueue.jobs).toHaveLength(0)
      expect(needs.rows.get(ok.id)?.status).toBe(VideoMaterialNeedStatus.DRAFT)
    })

    it('投递失败时把该项标记失败', async () => {
      const a = seedNeed()
      imageQueue.add.mockRejectedValueOnce(new Error('redis down'))
      await expect(service.generate(generation.id, { ids: [a.id] })).rejects.toThrow('redis down')
      expect(needs.rows.get(a.id)).toMatchObject({
        status: VideoMaterialNeedStatus.FAILED,
        error: '下发任务失败：redis down',
      })
    })
  })

  it('删除：生成中的项不能删除', async () => {
    const queued = seedNeed({ status: VideoMaterialNeedStatus.GENERATING, attempt: 1 })
    imageQueue.states.set(`${queued.id}-image-1`, 'active')
    await expect(service.remove(generation.id, queued.id)).rejects.toThrow('正在生成')
    const done = seedNeed({ status: VideoMaterialNeedStatus.COMPLETED })
    const set = await service.remove(generation.id, done.id)
    expect(set.items.map(item => item.id)).toEqual([queued.id])
  })

  it('查询时把队列任务已结束的排队项标记失败，参考图被删除后不给图片地址', async () => {
    const old = new Date(Date.now() - 120_000)
    const stuck = seedNeed({ status: VideoMaterialNeedStatus.QUEUED, attempt: 1, updatedAt: old })
    const fresh = seedNeed({
      status: VideoMaterialNeedStatus.QUEUED,
      attempt: 1,
      updatedAt: new Date(),
    })
    const live = seedNeed({
      status: VideoMaterialNeedStatus.GENERATING,
      attempt: 2,
      updatedAt: old,
    })
    imageQueue.states.set(`${live.id}-image-2`, 'active')
    const image = images.seed({ generationId: generation.id, role: VideoReferenceRole.REFERENCE })
    const done = seedNeed({ status: VideoMaterialNeedStatus.COMPLETED, imageId: image.id })
    const gone = seedNeed({
      status: VideoMaterialNeedStatus.COMPLETED,
      imageId: 'a1b2c3d4-0000-4000-8000-000000000009',
    })
    const set = await service.getSet(generation.id)
    const byId = new Map(set.items.map(item => [item.id, item]))
    expect(byId.get(stuck.id)).toMatchObject({
      status: VideoMaterialNeedStatus.FAILED,
      error: '生成任务已中断，请重新生成',
    })
    expect(byId.get(fresh.id)?.status).toBe(VideoMaterialNeedStatus.QUEUED)
    expect(byId.get(live.id)?.status).toBe(VideoMaterialNeedStatus.GENERATING)
    expect(byId.get(done.id)?.imageUrl).toContain(image.id)
    expect(byId.get(gone.id)).toMatchObject({ imageUrl: null, imageId: gone.imageId })
    expect(set).toMatchObject({ proposing: false, proposalError: '上次失败' })
  })
})
