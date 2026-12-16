/**
 * @file 素材拓展队列任务测试
 * @description 用 mock Agent、mock 存储与内存仓储验证素材需求分析任务（过期跳过、只为非需实拍镜头保留建议、替换未生成的 Agent 建议项、失败记录原因）与素材图生成任务（生成后作为 AI 生成的参考图加入并绑定到目标镜头、记录已采用的 v1 版本、重复执行不重复加图、附带已确认的设定图与产品照片、目标镜头全为需实拍时不调用 Agent 直接失败、首帧起拍的第 1 段不绑定并写说明、Agent 失败标记失败并抛出、脚本已更新时不绑定只写说明），以及处理器按任务名分派首次生成与继续优化、拒绝未知任务。
 */
import { Logger } from '@nestjs/common'
import { UnrecoverableError, type Job } from 'bullmq'
import {
  VideoGenerationStatus,
  VideoMaterialNeedOrigin,
  VideoMaterialNeedStatus,
  VideoReferenceOrigin,
  VideoReferenceRole,
  type VideoShot,
} from '@knowframe/shared'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { VideoMaterialNeedEntity } from '../entities/video-material-need.entity'
import type { VideoMaterialVersionEntity } from '../entities/video-material-version.entity'
import type { VideoProductViewEntity } from '../entities/video-product-view.entity'
import type { VideoReferenceImageEntity } from '../entities/video-reference-image.entity'
import { MaterialImageJobService } from '../materials/material-image-job.service'
import { MaterialImageProcessor } from '../materials/material-image.processor'
import {
  materialImageId,
  type MaterialImageJobData,
  materialVersionId,
} from '../materials/material-need.jobs'
import {
  acceptProposals,
  MaterialProposalJobService,
} from '../materials/material-proposal-job.service'
import { ReferenceImageService } from '../references/reference-image.service'
import { VideoStudioActivityService } from '../studio/video-studio-activity.service'
import {
  createDraftHistory,
  FakeQueue,
  fakeConfig,
  InMemoryRepository,
  PNG_BYTES,
} from './video-studio.fakes'

const shot = (visual: string): VideoShot => ({ startSec: 0, endSec: 3, visual, caption: '' })

describe('素材拓展队列任务', () => {
  let generations: InMemoryRepository<VideoGenerationEntity>
  let needs: InMemoryRepository<VideoMaterialNeedEntity>
  let images: InMemoryRepository<VideoReferenceImageEntity>
  let views: InMemoryRepository<VideoProductViewEntity>
  let versions: InMemoryRepository<VideoMaterialVersionEntity>
  let agent: MockAgentAdapter
  let storage: MockStorageAdapter
  let generation: VideoGenerationEntity

  const seedNeed = (overrides: Partial<VideoMaterialNeedEntity> = {}): VideoMaterialNeedEntity =>
    needs.seed({
      generationId: generation.id,
      position: needs.rows.size,
      shotIndexes: [0],
      purpose: '夜景氛围',
      prompt: '城市夜景，暖色灯光',
      name: '夜景',
      origin: VideoMaterialNeedOrigin.AGENT,
      status: VideoMaterialNeedStatus.QUEUED,
      attempt: 1,
      imageId: null,
      engine: null,
      error: null,
      note: null,
      ...overrides,
    })

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    jest.spyOn(Logger.prototype, 'error').mockImplementation()
    generations = new InMemoryRepository<VideoGenerationEntity>()
    needs = new InMemoryRepository<VideoMaterialNeedEntity>()
    images = new InMemoryRepository<VideoReferenceImageEntity>()
    views = new InMemoryRepository<VideoProductViewEntity>()
    versions = new InMemoryRepository<VideoMaterialVersionEntity>()
    agent = new MockAgentAdapter()
    storage = new MockStorageAdapter()
    generation = generations.seed({
      status: VideoGenerationStatus.SCRIPTED,
      attempt: 1,
      title: '耳机',
      inputText: null,
      imageDescription: null,
      imageKey: null,
      aspectRatio: '9:16',
      tradeOptions: null,
      productViewIds: {},
      productViewsConfirmedIds: null,
      shots: [shot('城市街头'), shot('【需实拍素材】工厂车间'), shot('办公桌')],
      materialProposalRound: 1,
      materialProposalError: null,
    })
  })

  afterEach(() => jest.restoreAllMocks())

  describe('MaterialProposalJobService', () => {
    let jobs: MaterialProposalJobService

    beforeEach(() => {
      jobs = new MaterialProposalJobService(
        generations as never,
        needs as never,
        images as never,
        agent,
        fakeConfig({ MATERIAL_PROPOSAL_TIMEOUT_MS: 5_000 }),
      )
    })

    it('替换未生成的 Agent 建议项，保留手动与已生成项，不为需实拍镜头建议', async () => {
      const oldDraft = seedNeed({ status: VideoMaterialNeedStatus.DRAFT, name: '旧建议' })
      const manual = seedNeed({
        status: VideoMaterialNeedStatus.DRAFT,
        origin: VideoMaterialNeedOrigin.MANUAL,
        name: '手动',
      })
      const call = jest.spyOn(agent, 'proposeMaterialNeeds')
      const result = await jobs.run(
        { generationId: generation.id, round: 1, note: '暖色' },
        'job-1',
      )
      expect(result).toEqual({ generationId: generation.id, skipped: false, count: 2 })
      expect(call).toHaveBeenCalledWith(
        expect.objectContaining({
          idempotencyKey: 'job-1',
          note: '暖色',
          maxItems: 7,
          timeoutMs: 5_000,
          shots: expect.arrayContaining([expect.objectContaining({ index: 1, liveFootage: true })]),
        }),
      )
      expect(needs.rows.has(oldDraft.id)).toBe(false)
      expect(needs.rows.has(manual.id)).toBe(true)
      const proposed = [...needs.rows.values()].filter(
        row => row.origin === VideoMaterialNeedOrigin.AGENT,
      )
      expect(proposed.map(row => row.shotIndexes)).toEqual([[0], [2]])
      expect(proposed.every(row => row.status === VideoMaterialNeedStatus.DRAFT)).toBe(true)
      expect(generation.materialProposalError).toBeNull()
    })

    it('过期任务跳过，失败时记录原因并抛出', async () => {
      const call = jest.spyOn(agent, 'proposeMaterialNeeds')
      await expect(jobs.run({ generationId: generation.id, round: 0 }, 'j')).resolves.toMatchObject(
        {
          skipped: true,
        },
      )
      expect(call).not.toHaveBeenCalled()
      call.mockRejectedValueOnce(new Error('agy timeout'))
      await expect(jobs.run({ generationId: generation.id, round: 1 }, 'j')).rejects.toThrow(
        'agy timeout',
      )
      expect(generation.materialProposalError).toBe('agy timeout')
    })

    it('acceptProposals 去掉需实拍与不存在的镜头、带标记与重名的建议', () => {
      const base = { purpose: '用途', prompt: '画面', name: 'A' }
      const accepted = acceptProposals(
        [
          { ...base, shotIndexes: [1, 0, 9] },
          { ...base, shotIndexes: [1] },
          { ...base, name: 'B', prompt: '[待补充：证书]', shotIndexes: [2] },
          { ...base, shotIndexes: [2] },
          { ...base, name: '已有', shotIndexes: [2] },
          { ...base, name: 'C', shotIndexes: [2] },
        ],
        generation.shots,
        new Set(['已有']),
        8,
      )
      expect(accepted.map(item => [item.name, item.shotIndexes])).toEqual([
        ['A', [0]],
        ['C', [2]],
      ])
    })
  })

  describe('MaterialImageJobService', () => {
    let jobs: MaterialImageJobService
    const data = (need: VideoMaterialNeedEntity): MaterialImageJobData => ({
      generationId: generation.id,
      needId: need.id,
      attempt: need.attempt,
    })

    beforeEach(() => {
      const referenceImages = new ReferenceImageService(
        generations as never,
        images as never,
        storage,
        new VideoStudioActivityService(
          new FakeQueue() as never,
          new FakeQueue() as never,
          new FakeQueue() as never,
        ),
        {} as never,
        needs as never,
      )
      jobs = new MaterialImageJobService(
        generations as never,
        needs as never,
        views as never,
        versions as never,
        agent,
        storage,
        referenceImages,
        fakeConfig({ MATERIAL_IMAGE_TIMEOUT_MS: 9_000 }),
        createDraftHistory(generations),
      )
    })

    it('生成后作为 AI 参考图加入并绑定到目标镜头，重复执行不重复加图', async () => {
      await storage.put({ key: 'sheet.png', body: PNG_BYTES, contentType: 'image/png' })
      await storage.put({ key: 'input.png', body: PNG_BYTES, contentType: 'image/png' })
      views.seed({
        id: 'a1b2c3d4-0000-4000-8000-00000000000a',
        generationId: generation.id,
        storageKey: 'sheet.png',
      })
      Object.assign(generation, {
        imageKey: 'input.png',
        productViewIds: { sheet: 'a1b2c3d4-0000-4000-8000-00000000000a' },
        productViewsConfirmedIds: { sheet: 'a1b2c3d4-0000-4000-8000-00000000000a' },
      })
      const need = seedNeed({ shotIndexes: [0, 2] })
      const call = jest.spyOn(agent, 'generateMaterialImage')
      const imageId = materialImageId(need.id, 1)

      await expect(jobs.run(data(need), 'job-1')).resolves.toEqual({
        needId: need.id,
        skipped: false,
        imageId,
      })
      expect(call).toHaveBeenCalledWith({
        idempotencyKey: 'job-1',
        prompt: need.prompt,
        aspectRatio: '9:16',
        references: [
          expect.objectContaining({ kind: 'sheet', label: '产品三视图设定图' }),
          expect.objectContaining({ kind: 'product' }),
        ],
        timeoutMs: 9_000,
      })
      expect(images.rows.get(imageId)).toMatchObject({
        role: VideoReferenceRole.REFERENCE,
        origin: VideoReferenceOrigin.AI_GENERATED,
        name: '夜景',
      })
      expect(needs.rows.get(need.id)).toMatchObject({
        status: VideoMaterialNeedStatus.COMPLETED,
        imageId,
        engine: 'mock',
        note: null,
        adoptedVersion: 1,
        versionSeq: 1,
      })
      expect(versions.rows.get(materialVersionId(need.id, 1))).toMatchObject({
        needId: need.id,
        version: 1,
        instruction: null,
        status: VideoMaterialNeedStatus.COMPLETED,
        storageKey: images.rows.get(imageId)?.storageKey,
        sha256: images.rows.get(imageId)?.sha256,
      })
      const shots = generations.rows.get(generation.id)?.shots ?? []
      expect(shots[0]?.resources).toEqual([{ kind: 'scene', name: '夜景', imageId }])
      expect(shots[0]?.visual).toBe('城市街头（画面参考：夜景）')
      expect(shots[1]?.resources).toBeUndefined()
      expect(shots[2]?.resources?.[0]?.imageId).toBe(imageId)
      expect(generations.rows.get(generation.id)?.draftRevision).toBe(1)

      needs.rows.get(need.id)!.status = VideoMaterialNeedStatus.GENERATING
      await jobs.run(data(need), 'job-1')
      expect([...images.rows.values()]).toHaveLength(1)
      expect(versions.rows.size).toBe(1)
      expect(generations.rows.get(generation.id)?.shots[0]?.resources).toHaveLength(1)
      expect(generations.rows.get(generation.id)?.draftRevision).toBe(1)
    })

    it('目标镜头全部改为需实拍时不调用 Agent，直接标记失败', async () => {
      const need = seedNeed({ shotIndexes: [1] })
      const call = jest.spyOn(agent, 'generateMaterialImage')
      await expect(jobs.run(data(need), 'j')).resolves.toMatchObject({ skipped: true })
      expect(call).not.toHaveBeenCalled()
      expect(needs.rows.get(need.id)).toMatchObject({
        status: VideoMaterialNeedStatus.FAILED,
        error: expect.stringContaining('需实拍素材'),
      })
      expect(images.rows.size).toBe(0)
    })

    it('Agent 失败时标记失败并抛出；过期任务跳过', async () => {
      const need = seedNeed()
      jest.spyOn(agent, 'generateMaterialImage').mockRejectedValueOnce(new Error('agy timeout'))
      await expect(jobs.run(data(need), 'j')).rejects.toThrow('agy timeout')
      expect(needs.rows.get(need.id)).toMatchObject({
        status: VideoMaterialNeedStatus.FAILED,
        error: 'agy timeout',
      })
      await expect(jobs.run(data(need), 'j')).resolves.toMatchObject({ skipped: true })
      await expect(jobs.run({ ...data(need), attempt: 2 }, 'j')).resolves.toMatchObject({
        skipped: true,
      })
    })

    it('首帧起拍的第 1 段不绑定生成的参考图，写入说明', async () => {
      Object.assign(generation, { clipSplitMode: 'per_shot', clipGuideMode: 'first_frame' })
      const need = seedNeed({ shotIndexes: [0, 2] })
      await jobs.run(data(need), 'j')
      const shots = generations.rows.get(generation.id)?.shots ?? []
      expect(shots[0]?.resources).toBeUndefined()
      expect(shots[2]?.resources?.[0]?.imageId).toBe(materialImageId(need.id, 1))
      expect(needs.rows.get(need.id)?.note).toBe(
        '未绑定：镜头 1属于首帧起拍的第 1 段，不使用参考图',
      )
    })
    it('生成期间任务开始执行时只加入参考图，不绑定分镜并写入说明', async () => {
      const need = seedNeed()
      jest.spyOn(agent, 'generateMaterialImage').mockImplementationOnce(async () => {
        generation.status = VideoGenerationStatus.RENDERING
        return { image: { bytes: PNG_BYTES, extension: 'png' }, engine: 'mock', durationMs: 0 }
      })
      await jobs.run(data(need), 'j')
      expect(needs.rows.get(need.id)).toMatchObject({
        status: VideoMaterialNeedStatus.COMPLETED,
        note: expect.stringContaining('未自动绑定'),
      })
      expect(generation.shots[0]?.resources).toBeUndefined()
    })
  })

  it('处理器按任务名与 jobId 交给执行服务，拒绝未知任务', async () => {
    const run = jest.fn(async () => ({ needId: 'n', skipped: true, imageId: null }))
    const refine = jest.fn(async () => ({ needId: 'n', version: 2, skipped: false }))
    const processor = new MaterialImageProcessor({ run } as never, { run: refine } as never)
    const data = {
      workspaceId: '12745def-2687-4ee1-aa45-7364e4fbed53',
      generationId: 'g',
      needId: 'n',
      attempt: 1,
    }
    await processor.process({ id: 'n-image-1', name: 'material-image-generate', data } as never)
    expect(run).toHaveBeenCalledWith(data, 'n-image-1')
    const { attempt: _attempt, ...rest } = data
    const refineData = { ...rest, version: 2 }
    await processor.process({
      id: 'n-refine-2',
      name: 'material-image-refine',
      data: refineData,
    } as never)
    expect(refine).toHaveBeenCalledWith(refineData, 'n-refine-2')
    const job = { name: 'other', data } as Job
    await expect(processor.process(job as never)).rejects.toBeInstanceOf(UnrecoverableError)
    expect(run).toHaveBeenCalledTimes(1)
    expect(refine).toHaveBeenCalledTimes(1)
  })
})
