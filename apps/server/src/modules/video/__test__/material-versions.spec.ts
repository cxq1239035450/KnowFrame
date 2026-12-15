/**
 * @file 素材图继续优化与版本测试
 * @description 用 mock Agent、mock 存储、内存仓储与队列替身验证继续优化：提交时新增排队中的版本并按确定性 jobId 投递、拒绝未完成、参考图已删除、已有版本在生成中与超过版本上限，历史完成项补建 v1；执行任务以基础版本为底生成新版本文件、不新增参考图也不自动采用、失败标记失败并抛出、过期跳过；采用版本替换参考图内容而 id 与分镜绑定不变、重复采用幂等、任务执行中拒绝，且内容变化让生成前审核与镜头请求快照失效；删除版本的限制；mock 生图在继续优化时的确定性。
 */
import { Logger } from '@nestjs/common'
import {
  BotReviewStatus,
  VIDEO_MAX_MATERIAL_VERSIONS,
  VideoGenerationStatus,
  VideoMaterialNeedOrigin,
  VideoMaterialNeedStatus,
  VideoReferenceOrigin,
  VideoReferenceRole,
  VideoResourceKind,
  type VideoShot,
} from '@knowframe/shared'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import { sha256 } from '@utils/hash.util'
import { encodeSolidPng } from '@utils/image.util'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { VideoMaterialNeedEntity } from '../entities/video-material-need.entity'
import type { VideoMaterialVersionEntity } from '../entities/video-material-version.entity'
import type { VideoProductViewEntity } from '../entities/video-product-view.entity'
import type { VideoReferenceImageEntity } from '../entities/video-reference-image.entity'
import { materialVersionId } from '../materials/material-need.jobs'
import { MaterialNeedService } from '../materials/material-need.service'
import { MaterialRefineJobService } from '../materials/material-refine-job.service'
import { MaterialVersionService } from '../materials/material-version.service'
import { ReferenceImageService } from '../references/reference-image.service'
import { isProductionReviewed, productionHash } from '../studio/production-review'
import { VideoStudioActivityService } from '../studio/video-studio-activity.service'
import { FakeQueue, fakeConfig, InMemoryRepository } from './video-studio.fakes'

const IMAGE_ID = '0b6f3f5e-1f53-4a47-9b5c-7f0d2c6b9a01'
const V1_BYTES = encodeSolidPng(4, 4, [10, 20, 30])
const V1_KEY = `video-studio/references/g/${IMAGE_ID}.png`

const shot = (visual: string, imageId?: string): VideoShot => ({
  startSec: 0,
  endSec: 3,
  visual,
  caption: '',
  ...(imageId && { resources: [{ kind: VideoResourceKind.SCENE, name: '夜景', imageId }] }),
})

describe('素材图继续优化与版本', () => {
  let generations: InMemoryRepository<VideoGenerationEntity>
  let needs: InMemoryRepository<VideoMaterialNeedEntity>
  let versions: InMemoryRepository<VideoMaterialVersionEntity>
  let images: InMemoryRepository<VideoReferenceImageEntity>
  let views: InMemoryRepository<VideoProductViewEntity>
  let imageQueue: FakeQueue
  let storage: MockStorageAdapter
  let agent: MockAgentAdapter
  let activity: VideoStudioActivityService
  let service: MaterialVersionService
  let jobs: MaterialRefineJobService
  let generation: VideoGenerationEntity
  let need: VideoMaterialNeedEntity

  const seedVersion = (patch: Partial<VideoMaterialVersionEntity>): VideoMaterialVersionEntity =>
    versions.seed({
      id: materialVersionId(need.id, patch.version ?? 1),
      generationId: generation.id,
      needId: need.id,
      version: 1,
      baseVersion: null,
      instruction: null,
      status: VideoMaterialNeedStatus.COMPLETED,
      storageKey: V1_KEY,
      contentType: 'image/png',
      sha256: sha256(V1_BYTES),
      engine: 'mock',
      error: null,
      ...patch,
    })

  const refineJob = (version: number) => ({
    generationId: generation.id,
    needId: need.id,
    version,
  })

  beforeEach(async () => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    jest.spyOn(Logger.prototype, 'error').mockImplementation()
    generations = new InMemoryRepository<VideoGenerationEntity>()
    needs = new InMemoryRepository<VideoMaterialNeedEntity>()
    versions = new InMemoryRepository<VideoMaterialVersionEntity>()
    images = new InMemoryRepository<VideoReferenceImageEntity>()
    views = new InMemoryRepository<VideoProductViewEntity>()
    imageQueue = new FakeQueue()
    storage = new MockStorageAdapter()
    agent = new MockAgentAdapter()
    activity = new VideoStudioActivityService(
      new FakeQueue() as never,
      new FakeQueue() as never,
      new FakeQueue() as never,
    )
    const needService = new MaterialNeedService(
      generations as never,
      needs as never,
      images as never,
      versions as never,
      new FakeQueue() as never,
      imageQueue as never,
      activity,
    )
    service = new MaterialVersionService(
      generations as never,
      needs as never,
      versions as never,
      images as never,
      imageQueue as never,
      storage,
      activity,
      needService,
    )
    jobs = new MaterialRefineJobService(
      generations as never,
      needs as never,
      versions as never,
      views as never,
      agent,
      storage,
      fakeConfig({ MATERIAL_IMAGE_TIMEOUT_MS: 9_000 }),
    )
    generation = generations.seed({
      status: VideoGenerationStatus.SCRIPTED,
      attempt: 1,
      imageKey: null,
      aspectRatio: '9:16',
      productViewIds: {},
      productViewsConfirmedIds: null,
      shots: [shot('城市街头（画面参考：夜景）', IMAGE_ID), shot('【需实拍素材】工厂车间')],
      materialProposalRound: 0,
      materialProposalError: null,
    })
    await storage.put({ key: V1_KEY, body: V1_BYTES, contentType: 'image/png' })
    images.seed({
      id: IMAGE_ID,
      generationId: generation.id,
      role: VideoReferenceRole.REFERENCE,
      name: '夜景',
      assetId: 'a1b2c3d4-0000-4000-8000-00000000000a',
      origin: VideoReferenceOrigin.AI_GENERATED,
      storageKey: V1_KEY,
      contentType: 'image/png',
      sha256: sha256(V1_BYTES),
    })
    need = needs.seed({
      generationId: generation.id,
      position: 0,
      shotIndexes: [0],
      purpose: '夜景氛围',
      prompt: '城市夜景，暖色灯光',
      name: '夜景',
      origin: VideoMaterialNeedOrigin.AGENT,
      status: VideoMaterialNeedStatus.COMPLETED,
      attempt: 1,
      imageId: IMAGE_ID,
      adoptedVersion: 1,
      versionSeq: 1,
      engine: 'mock',
      error: null,
      note: null,
    })
  })

  afterEach(() => jest.restoreAllMocks())

  describe('refine', () => {
    it('新增排队中的版本并按确定性 jobId 投递，基础为当前采用的版本', async () => {
      seedVersion({})
      const set = await service.refine(generation.id, need.id, { instruction: '背景更暗' })
      const v2 = versions.rows.get(materialVersionId(need.id, 2))
      expect(v2).toMatchObject({
        version: 2,
        baseVersion: 1,
        instruction: '背景更暗',
        status: VideoMaterialNeedStatus.QUEUED,
      })
      expect(needs.rows.get(need.id)).toMatchObject({ versionSeq: 2, adoptedVersion: 1 })
      expect(imageQueue.jobs).toEqual([
        {
          name: 'material-image-refine',
          data: { generationId: generation.id, needId: need.id, version: 2 },
          opts: expect.objectContaining({ jobId: `${need.id}-refine-2`, attempts: 1 }),
        },
      ])
      expect(set.items[0]?.versions.map(item => [item.version, item.status, item.adopted])).toEqual(
        [
          [1, 'completed', true],
          [2, 'queued', false],
        ],
      )
      await expect(
        service.refine(generation.id, need.id, { instruction: '再暗一些' }),
      ).rejects.toThrow('还在生成')
      expect(imageQueue.jobs).toHaveLength(1)
    })

    it('历史完成项没有版本记录时按参考图补建 v1', async () => {
      Object.assign(need, { adoptedVersion: null, versionSeq: 0 })
      await service.refine(generation.id, need.id, { instruction: '去掉人物' })
      expect(versions.rows.get(materialVersionId(need.id, 1))).toMatchObject({
        version: 1,
        storageKey: V1_KEY,
        status: VideoMaterialNeedStatus.COMPLETED,
      })
      expect(versions.rows.get(materialVersionId(need.id, 2))?.baseVersion).toBe(1)
      expect(needs.rows.get(need.id)).toMatchObject({ adoptedVersion: 1, versionSeq: 2 })
    })

    it('拒绝未完成、参考图已删除与超过版本上限', async () => {
      seedVersion({})
      need.status = VideoMaterialNeedStatus.FAILED
      await expect(service.refine(generation.id, need.id, { instruction: 'x' })).rejects.toThrow(
        '已生成完成',
      )
      need.status = VideoMaterialNeedStatus.COMPLETED
      for (let version = 2; version <= VIDEO_MAX_MATERIAL_VERSIONS; version++)
        seedVersion({ version, baseVersion: 1, instruction: '调整' })
      need.versionSeq = VIDEO_MAX_MATERIAL_VERSIONS
      await expect(service.refine(generation.id, need.id, { instruction: 'x' })).rejects.toThrow(
        `最多保留 ${VIDEO_MAX_MATERIAL_VERSIONS} 个版本`,
      )
      images.rows.clear()
      await expect(service.refine(generation.id, need.id, { instruction: 'x' })).rejects.toThrow(
        '参考图已删除',
      )
      expect(imageQueue.jobs).toHaveLength(0)
    })

    it('投递失败时把版本标记失败', async () => {
      seedVersion({})
      imageQueue.add.mockRejectedValueOnce(new Error('redis down'))
      await expect(service.refine(generation.id, need.id, { instruction: 'x' })).rejects.toThrow(
        'redis down',
      )
      expect(versions.rows.get(materialVersionId(need.id, 2))).toMatchObject({
        status: VideoMaterialNeedStatus.FAILED,
        error: expect.stringContaining('redis down'),
      })
    })
  })

  describe('MaterialRefineJobService', () => {
    it('以基础版本为底生成新版本文件，不新增参考图、不自动采用；重复执行跳过', async () => {
      seedVersion({})
      seedVersion({ version: 2, baseVersion: 1, instruction: '背景更暗', status: 'queued' })
      const call = jest.spyOn(agent, 'generateMaterialImage')
      await expect(jobs.run(refineJob(2), `${need.id}-refine-2`)).resolves.toEqual({
        needId: need.id,
        version: 2,
        skipped: false,
      })
      expect(call).toHaveBeenCalledWith(
        expect.objectContaining({
          idempotencyKey: `${need.id}-refine-2`,
          prompt: need.prompt,
          aspectRatio: '9:16',
          refine: { baseImage: { bytes: V1_BYTES, extension: 'png' }, instruction: '背景更暗' },
          timeoutMs: 9_000,
        }),
      )
      const v2 = versions.rows.get(materialVersionId(need.id, 2))
      expect(v2).toMatchObject({
        status: VideoMaterialNeedStatus.COMPLETED,
        storageKey: `video-studio/materials/${generation.id}/${need.id}/v2.png`,
        engine: 'mock',
      })
      expect(await storage.get(v2?.storageKey ?? '')).not.toBeNull()
      expect(images.rows.size).toBe(1)
      expect(images.rows.get(IMAGE_ID)?.storageKey).toBe(V1_KEY)
      expect(needs.rows.get(need.id)?.adoptedVersion).toBe(1)
      await expect(jobs.run(refineJob(2), 'j')).resolves.toMatchObject({ skipped: true })
      expect(call).toHaveBeenCalledTimes(1)
    })

    it('Agent 失败时标记失败并抛出，之后的同一任务跳过', async () => {
      seedVersion({})
      seedVersion({ version: 2, baseVersion: 1, instruction: '暗', status: 'generating' })
      jest.spyOn(agent, 'generateMaterialImage').mockRejectedValueOnce(new Error('agy timeout'))
      await expect(jobs.run(refineJob(2), 'j')).rejects.toThrow('agy timeout')
      expect(versions.rows.get(materialVersionId(need.id, 2))).toMatchObject({
        status: VideoMaterialNeedStatus.FAILED,
        error: 'agy timeout',
      })
      await expect(jobs.run(refineJob(2), 'j')).resolves.toMatchObject({ skipped: true })
    })

    it('基础版本图片缺失时不调用 Agent，直接失败', async () => {
      seedVersion({ storageKey: 'missing.png' })
      seedVersion({ version: 2, baseVersion: 1, instruction: '暗', status: 'queued' })
      const call = jest.spyOn(agent, 'generateMaterialImage')
      await expect(jobs.run(refineJob(2), 'j')).resolves.toMatchObject({ skipped: true })
      expect(call).not.toHaveBeenCalled()
      expect(versions.rows.get(materialVersionId(need.id, 2))?.status).toBe('failed')
    })
  })

  describe('adopt', () => {
    const V2_BYTES = encodeSolidPng(4, 4, [200, 10, 10])
    const V2_KEY = 'video-studio/materials/g/n/v2.png'

    beforeEach(async () => {
      await storage.put({ key: V2_KEY, body: V2_BYTES, contentType: 'image/png' })
      seedVersion({})
      seedVersion({
        version: 2,
        baseVersion: 1,
        instruction: '背景更暗',
        storageKey: V2_KEY,
        sha256: sha256(V2_BYTES),
      })
      need.versionSeq = 2
    })

    it('替换参考图内容，参考图 id 与分镜绑定不变，重复采用幂等', async () => {
      const shotsBefore = JSON.stringify(generation.shots)
      const set = await service.adopt(generation.id, need.id, materialVersionId(need.id, 2))
      expect(images.rows.get(IMAGE_ID)).toMatchObject({
        storageKey: V2_KEY,
        sha256: sha256(V2_BYTES),
        assetId: null,
        origin: VideoReferenceOrigin.AI_GENERATED,
      })
      expect(JSON.stringify(generations.rows.get(generation.id)?.shots)).toBe(shotsBefore)
      expect(needs.rows.get(need.id)?.adoptedVersion).toBe(2)
      expect(set.items[0]?.versions.map(item => item.adopted)).toEqual([false, true])
      expect(set.items[0]?.imageUrl).toContain(`rev=${sha256(V2_BYTES).slice(0, 12)}`)

      await service.adopt(generation.id, need.id, materialVersionId(need.id, 2))
      expect(needs.rows.get(need.id)?.adoptedVersion).toBe(2)
      await service.adopt(generation.id, need.id, materialVersionId(need.id, 1))
      expect(images.rows.get(IMAGE_ID)?.storageKey).toBe(V1_KEY)
    })

    it('采用后生成前审核与镜头请求快照随内容变化失效', async () => {
      const referenceImages = new ReferenceImageService(
        generations as never,
        images as never,
        storage,
        activity,
        {} as never,
        needs as never,
      )
      const before = await referenceImages.loadForRender(generation)
      Object.assign(generation, {
        productViewIds: { skipped: true },
        productViewsConfirmedIds: { skipped: true },
        scriptReviewStatus: BotReviewStatus.COMPLETED,
      })
      generation.scriptReviewScorecard = {
        productionHash: productionHash(generation, before),
      } as VideoGenerationEntity['scriptReviewScorecard']
      expect(isProductionReviewed(generation, before)).toBe(true)

      await service.adopt(generation.id, need.id, materialVersionId(need.id, 2))
      const after = await referenceImages.loadForRender(generation)
      expect(after.referenceIds).toEqual(before.referenceIds)
      expect(after.references[0]).toEqual({
        key: V2_KEY,
        sha256: sha256(V2_BYTES),
        extension: 'png',
      })
      expect(productionHash(generation, after)).not.toBe(productionHash(generation, before))
      expect(isProductionReviewed(generation, after)).toBe(false)
    })

    it('任务执行中、版本未完成时拒绝', async () => {
      jest
        .spyOn(activity, 'assertIdle')
        .mockRejectedValueOnce(new Error('该生成任务正在进行中，请稍后再试'))
      await expect(
        service.adopt(generation.id, need.id, materialVersionId(need.id, 2)),
      ).rejects.toThrow('正在进行中')
      seedVersion({ version: 3, baseVersion: 2, instruction: 'x', status: 'generating' })
      await expect(
        service.adopt(generation.id, need.id, materialVersionId(need.id, 3)),
      ).rejects.toThrow('只能采用已生成完成的版本')
      expect(images.rows.get(IMAGE_ID)?.storageKey).toBe(V1_KEY)
    })

    it('删除版本：当前采用与生成中的版本不能删除，删除后版本号不复用', async () => {
      await expect(
        service.removeVersion(generation.id, need.id, materialVersionId(need.id, 1)),
      ).rejects.toThrow('当前采用的版本不能删除')
      const set = await service.removeVersion(generation.id, need.id, materialVersionId(need.id, 2))
      expect(set.items[0]?.versions.map(item => item.version)).toEqual([1])
      expect(await storage.get(V2_KEY)).not.toBeNull()
      await service.refine(generation.id, need.id, { instruction: '再试一次' })
      expect(imageQueue.jobs[0]?.opts.jobId).toBe(`${need.id}-refine-3`)
      await expect(
        service.removeVersion(generation.id, need.id, materialVersionId(need.id, 3)),
      ).rejects.toThrow('正在生成')
    })
  })

  it('mock 生图在继续优化时随基础图与修改说明确定性变化', async () => {
    const input = { idempotencyKey: 'k', prompt: '夜景', aspectRatio: '9:16', references: [] }
    const base = { bytes: V1_BYTES, extension: 'png' as const }
    const refined = await agent.generateMaterialImage({
      ...input,
      refine: { baseImage: base, instruction: '更暗' },
      timeoutMs: 1,
    })
    const again = await agent.generateMaterialImage({
      ...input,
      refine: { baseImage: base, instruction: '更暗' },
      timeoutMs: 1,
    })
    const plain = await agent.generateMaterialImage({ ...input, timeoutMs: 1 })
    const other = await agent.generateMaterialImage({
      ...input,
      refine: { baseImage: base, instruction: '更亮' },
      timeoutMs: 1,
    })
    expect(refined.image.bytes.equals(again.image.bytes)).toBe(true)
    expect(refined.image.bytes.equals(plain.image.bytes)).toBe(false)
    expect(refined.image.bytes.equals(other.image.bytes)).toBe(false)
  })
})
