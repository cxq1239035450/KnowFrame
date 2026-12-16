/**
 * @file 产品三视图设定图服务测试
 * @description 验证设定图的生成与重新生成（登记一张待生成的设定图、提交版本号、确定性 jobId、不自动重试、执行中返回 409、投递失败标记失败）、脚本完成后的首次自动生成、人工上传的校验与存储、切换历史版本、确认与确认后改动自动退回未确认（旧版按视角的确认不再有效）、并发修改冲突、存入素材库的真实性标注，以及供渲染读取已确认的设定图；使用内存仓储、假队列与 mock 存储。
 */
import { Logger } from '@nestjs/common'
import {
  AssetAuthenticity,
  AssetSource,
  ErrorCode,
  ProductViewSource,
  ProductViewStatus,
  VIDEO_MAX_IMAGE_BYTES,
  VideoContentDirection,
  VideoGenerationStatus,
  VideoTradePresetId,
} from '@knowframe/shared'
import { JobName } from '@enums/queue.enum'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { MockMediaProbeAdapter } from '@integrations/media-probe/adapters/mock.adapter'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import { AssetLibraryService } from '@modules/asset/asset-library.service'
import type { AssetEntity } from '@modules/asset/entities/asset.entity'
import { sha256 } from '@utils/hash.util'
import { encodeSolidPng } from '@utils/image.util'
import { InMemoryRepository as AssetRepository } from '@utils/__test__/in-memory.fakes'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { VideoProductViewEntity } from '../entities/video-product-view.entity'
import { INTERRUPTED_MESSAGE } from '../views/product-view.mapper'
import { VideoStudioActivityService } from '../studio/video-studio-activity.service'
import { ProductViewService } from '../views/product-view.service'
import { FakeQueue, InMemoryRepository, PNG_BYTES } from './video-studio.fakes'

const generationDefaults: Partial<VideoGenerationEntity> = {
  inputText: '新品耳机',
  title: '耳机',
  imageDescription: null,
  imageKey: null,
  productViewIds: {},
  productViewsConfirmedIds: null,
  productViewsConfirmedAt: null,
  productViewRound: 0,
}

const IMAGE = { buffer: PNG_BYTES, size: PNG_BYTES.length }

describe('ProductViewService', () => {
  let generations: InMemoryRepository<VideoGenerationEntity>
  let views: InMemoryRepository<VideoProductViewEntity>
  let queue: FakeQueue
  let clipQueue: FakeQueue
  let storage: MockStorageAdapter
  let service: ProductViewService

  const seedGeneration = (overrides: Partial<VideoGenerationEntity> = {}): VideoGenerationEntity =>
    generations.seed({ ...generationDefaults, ...overrides })

  /** 登记一张已生成成功并写入存储的设定图 */
  const seedSucceeded = async (
    generationId: string,
    view = 'sheet',
    bytes: Buffer = PNG_BYTES,
  ): Promise<VideoProductViewEntity> => {
    const row = views.seed({
      generationId,
      view,
      source: ProductViewSource.GENERATED,
      round: 1,
      status: ProductViewStatus.SUCCEEDED,
      contentType: 'image/png',
      sha256: sha256(bytes),
      note: null,
      engine: 'mock',
      error: null,
    })
    row.storageKey = `video-studio/generations/${generationId}/views/${row.id}.png`
    await storage.put({ key: row.storageKey, body: bytes, contentType: 'image/png' })
    return row
  }

  /** 已选用设定图（未确认）的生成任务 */
  const seedSelected = async (
    overrides: Partial<VideoGenerationEntity> = {},
  ): Promise<{ generation: VideoGenerationEntity; sheetId: string }> => {
    const generation = seedGeneration({ productViewRound: 1, ...overrides })
    const sheetId = (await seedSucceeded(generation.id)).id
    generation.productViewIds = { sheet: sheetId }
    return { generation, sheetId }
  }

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    generations = new InMemoryRepository<VideoGenerationEntity>()
    views = new InMemoryRepository<VideoProductViewEntity>()
    queue = new FakeQueue()
    storage = new MockStorageAdapter()
    clipQueue = new FakeQueue()
    service = new ProductViewService(
      generations as never,
      views as never,
      queue as never,
      storage,
      new VideoStudioActivityService(
        new FakeQueue() as never,
        clipQueue as never,
        new FakeQueue() as never,
      ),
      new AssetLibraryService(
        new AssetRepository<AssetEntity>() as never,
        storage,
        new MockMediaProbeAdapter(),
        new AssetRepository() as never,
        new AssetRepository() as never,
      ),
    )
  })

  afterEach(() => jest.restoreAllMocks())

  describe('saveToLibrary', () => {
    const inWorkspace = <T>(work: () => Promise<T>): Promise<T> =>
      runInWorkspace('12745def-2687-4ee1-aa45-7364e4fbed53', work)

    it('生成的版本固定标注为 AI 生成，按任务标题与版本命名', async () => {
      const { generation, sheetId } = await seedSelected()
      const { asset, created } = await inWorkspace(() =>
        service.saveToLibrary(generation.id, sheetId, {
          authenticity: AssetAuthenticity.REAL_PHOTO,
        }),
      )
      expect(created).toBe(true)
      expect(asset).toMatchObject({
        name: '耳机 三视图第 1 版',
        source: AssetSource.PRODUCT_VIEW,
        sourceGenerationId: generation.id,
        authenticity: AssetAuthenticity.AI_GENERATED,
      })
    })

    it('上传的版本按用户选择标注真实性，可自定义名称', async () => {
      const generation = seedGeneration({ title: null })
      const bytes = encodeSolidPng(3, 3, [9, 9, 9])
      const set = await service.upload(generation.id, { buffer: bytes, size: bytes.length })
      const viewId = set.current!.id
      const plain = await inWorkspace(() => service.saveToLibrary(generation.id, viewId, {}))
      expect(plain.asset).toMatchObject({
        name: '三视图上传版',
        authenticity: AssetAuthenticity.UNKNOWN,
      })
      const other = seedGeneration()
      const otherSet = await service.upload(other.id, IMAGE)
      const named = await inWorkspace(() =>
        service.saveToLibrary(other.id, otherSet.current!.id, {
          name: '实拍三视图',
          authenticity: AssetAuthenticity.REAL_PHOTO,
        }),
      )
      expect(named.asset).toMatchObject({
        name: '实拍三视图',
        authenticity: AssetAuthenticity.REAL_PHOTO,
      })
    })

    it('未生成成功或不存在的版本不能存入', async () => {
      const generation = seedGeneration()
      await service.generate(generation.id, {})
      const pending = [...views.rows.values()][0]!
      await expect(
        inWorkspace(() => service.saveToLibrary(generation.id, pending.id, {})),
      ).rejects.toMatchObject({ errorCode: ErrorCode.INVALID_STATE })
      await expect(
        service.saveToLibrary(generation.id, '00000000-0000-4000-8000-000000000000', {}),
      ).rejects.toMatchObject({ errorCode: ErrorCode.NOT_FOUND })
    })
  })

  it('镜头任务执行中禁止改选、替换或重生设定图，队列已中断则可操作', async () => {
    const generation = seedGeneration({ status: VideoGenerationStatus.RENDERING, attempt: 2 })
    clipQueue.states.set(generation.id + '-render-2', 'active')
    await expect(service.upload(generation.id, IMAGE)).rejects.toThrow('正在进行')
    await expect(service.generate(generation.id, {})).rejects.toThrow('正在进行')
    await expect(service.select(generation.id, 'old')).rejects.toThrow('正在进行')
    expect(queue.jobs).toHaveLength(0)
    expect(views.rows.size).toBe(0)
    clipQueue.states.clear()
    await expect(service.upload(generation.id, IMAGE)).resolves.toMatchObject({ confirmed: false })
  })

  describe('generate', () => {
    it('登记一张待生成的设定图、版本号加 1，按确定性 jobId 投递且不自动重试', async () => {
      const generation = seedGeneration()
      const set = await service.generate(generation.id, {})

      expect(generations.rows.get(generation.id)?.productViewRound).toBe(1)
      expect(set.running).toBe(true)
      expect(set.history).toHaveLength(1)
      expect(set.history[0]?.status).toBe(ProductViewStatus.PENDING)
      expect(set.current).toBeNull()
      expect([...views.rows.values()]).toEqual([
        expect.objectContaining({ view: 'sheet', round: 1, note: null }),
      ])
      expect(queue.add).toHaveBeenCalledTimes(1)
      expect(queue.add).toHaveBeenCalledWith(
        JobName.PRODUCT_VIEWS_GENERATE,
        { generationId: generation.id, round: 1 },
        expect.objectContaining({ jobId: `${generation.id}-views-1`, attempts: 1 }),
      )
    })

    it('附带修改意见重新生成，生成完成前保留当前选用', async () => {
      const { generation, sheetId } = await seedSelected()
      await service.generate(generation.id, { note: '背景更亮' })

      const pending = [...views.rows.values()].filter(
        row => row.status === ProductViewStatus.PENDING,
      )
      expect(pending).toEqual([
        expect.objectContaining({ view: 'sheet', note: '背景更亮', round: 2 }),
      ])
      expect(generations.rows.get(generation.id)?.productViewIds).toEqual({ sheet: sheetId })
      expect(queue.jobs[0]?.opts.jobId).toBe(`${generation.id}-views-2`)
    })

    it('生成执行中再次生成、上传、切换或确认都返回 409 INVALID_STATE', async () => {
      const generation = seedGeneration()
      await service.generate(generation.id, {})
      const conflict = { errorCode: ErrorCode.INVALID_STATE, status: 409 }

      await expect(service.generate(generation.id, {})).rejects.toMatchObject(conflict)
      await expect(service.upload(generation.id, IMAGE)).rejects.toMatchObject(conflict)
      await expect(service.select(generation.id, 'x')).rejects.toMatchObject(conflict)
      await expect(service.confirm(generation.id)).rejects.toMatchObject(conflict)
      expect(queue.add).toHaveBeenCalledTimes(1)
    })

    it('队列中已没有任务时未完成的设定图显示为中断，并允许重新生成', async () => {
      const generation = seedGeneration()
      await service.generate(generation.id, {})
      queue.states.clear()

      const set = await service.getSet(generation.id)
      expect(set.running).toBe(false)
      expect(set.history[0]).toMatchObject({
        status: ProductViewStatus.FAILED,
        error: INTERRUPTED_MESSAGE,
      })

      await service.generate(generation.id, {})
      expect(queue.jobs.map(job => job.opts.jobId)).toEqual([
        `${generation.id}-views-1`,
        `${generation.id}-views-2`,
      ])
    })

    it('投递失败时把本轮登记的设定图标记为失败并抛出错误', async () => {
      const generation = seedGeneration()
      queue.add.mockRejectedValueOnce(new Error('redis down'))

      await expect(service.generate(generation.id, {})).rejects.toThrow('redis down')
      const rows = [...views.rows.values()]
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({
        status: ProductViewStatus.FAILED,
        error: '下发任务失败：redis down',
      })
    })

    it('读取后版本号被并发修改时返回 INVALID_STATE 且不登记、不投递', async () => {
      const generation = seedGeneration()
      jest.spyOn(generations, 'update').mockResolvedValueOnce({ affected: 0 })
      await expect(service.generate(generation.id, {})).rejects.toMatchObject({
        errorCode: ErrorCode.INVALID_STATE,
      })
      expect(views.rows.size).toBe(0)
      expect(queue.add).not.toHaveBeenCalled()
    })

    it('不存在的生成任务返回 NOT_FOUND', async () => {
      await expect(service.generate('missing', {})).rejects.toMatchObject({
        errorCode: ErrorCode.NOT_FOUND,
      })
    })
  })

  describe('getSet', () => {
    it('只列出设定图，旧版按视角的图片与旧的选用都被忽略', async () => {
      const generation = seedGeneration({ productViewRound: 1 })
      const legacy = await seedSucceeded(generation.id, 'front')
      const sheet = await seedSucceeded(generation.id)
      generation.productViewIds = { front: legacy.id } as never

      const set = await service.getSet(generation.id)
      expect(set.history.map(item => item.id)).toEqual([sheet.id])
      expect(set.current).toBeNull()
      expect(set.confirmed).toBe(false)
    })
  })

  describe('startInitialQuietly', () => {
    it('版本号为 0 时自动生成一张', async () => {
      const generation = seedGeneration()
      await service.startInitialQuietly(generation.id)
      expect(queue.add).toHaveBeenCalledTimes(1)
      expect(views.rows.size).toBe(1)
    })

    it('已经生成或上传过（版本号不为 0）、企业实力无产品原图或生成任务不存在时不自动生成', async () => {
      const generation = seedGeneration({ productViewRound: 2 })
      await service.startInitialQuietly(generation.id)
      const companyTask = seedGeneration({
        imageKey: null,
        tradeOptions: {
          presetId: VideoTradePresetId.COMPANY_OVERVIEW,
          contentDirection: VideoContentDirection.COMPANY,
        } as never,
      })
      await service.startInitialQuietly(companyTask.id)
      await service.startInitialQuietly('missing')
      expect(queue.add).not.toHaveBeenCalled()
      expect(views.rows.size).toBe(0)
    })

    it('投递失败只记录日志，不抛出错误', async () => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation()
      const generation = seedGeneration()
      queue.add.mockRejectedValueOnce(new Error('redis down'))
      await expect(service.startInitialQuietly(generation.id)).resolves.toBeUndefined()
      expect(warn).toHaveBeenCalledWith(
        expect.objectContaining({ generationId: generation.id, reason: 'redis down' }),
      )
    })
  })

  describe('upload', () => {
    it('缺少图片、空文件、超过上限或格式不支持时返回 VALIDATION_FAILED', async () => {
      const generation = seedGeneration()
      const failed = { errorCode: ErrorCode.VALIDATION_FAILED, status: 400 }
      await expect(service.upload(generation.id)).rejects.toMatchObject(failed)
      await expect(
        service.upload(generation.id, { buffer: Buffer.alloc(0), size: 0 }),
      ).rejects.toMatchObject(failed)
      await expect(
        service.upload(generation.id, { buffer: PNG_BYTES, size: VIDEO_MAX_IMAGE_BYTES + 1 }),
      ).rejects.toMatchObject(failed)
      await expect(
        service.upload(generation.id, { buffer: Buffer.from('not an image'), size: 12 }),
      ).rejects.toMatchObject(failed)
      expect(views.rows.size).toBe(0)
      expect(generations.rows.get(generation.id)?.productViewRound).toBe(0)
    })

    it('存储到生成任务的三视图目录并立即选用，版本号加 1', async () => {
      const generation = seedGeneration()
      const set = await service.upload(generation.id, IMAGE)

      const uploaded = set.current
      expect(uploaded).toMatchObject({
        source: ProductViewSource.UPLOADED,
        status: ProductViewStatus.SUCCEEDED,
        imageUrl: expect.stringContaining(`/product-views/items/${uploaded?.id}/image`),
      })
      const key = `video-studio/generations/${generation.id}/views/${uploaded?.id}.png`
      expect(await storage.get(key)).toEqual(PNG_BYTES)
      expect(views.rows.get(uploaded?.id ?? '')).toMatchObject({
        view: 'sheet',
        storageKey: key,
        contentType: 'image/png',
        sha256: sha256(PNG_BYTES),
        round: null,
      })
      expect(generations.rows.get(generation.id)).toMatchObject({
        productViewRound: 1,
        productViewIds: { sheet: uploaded?.id },
      })
      expect(await service.getImage(generation.id, uploaded?.id ?? '')).toEqual({
        key,
        contentType: 'image/png',
        size: PNG_BYTES.length,
      })
      expect(queue.add).not.toHaveBeenCalled()
    })
  })

  describe('select', () => {
    it('切换为已生成成功的历史版本；已是当前选用时不改变版本号', async () => {
      const { generation } = await seedSelected()
      const older = await seedSucceeded(generation.id)

      const set = await service.select(generation.id, older.id)
      expect(set.current?.id).toBe(older.id)
      expect(generations.rows.get(generation.id)?.productViewRound).toBe(2)

      await service.select(generation.id, older.id)
      expect(generations.rows.get(generation.id)?.productViewRound).toBe(2)
    })

    it('未生成成功返回 INVALID_STATE，不存在、旧版视角图片或其他任务的图片返回 NOT_FOUND', async () => {
      const { generation, sheetId } = await seedSelected()
      const failed = views.seed({
        generationId: generation.id,
        view: 'sheet',
        status: ProductViewStatus.FAILED,
        storageKey: null,
      })
      const legacy = await seedSucceeded(generation.id, 'back')
      await expect(service.select(generation.id, failed.id)).rejects.toMatchObject({
        errorCode: ErrorCode.INVALID_STATE,
      })
      await expect(service.select(generation.id, 'missing')).rejects.toMatchObject({
        errorCode: ErrorCode.NOT_FOUND,
      })
      await expect(service.select(generation.id, legacy.id)).rejects.toMatchObject({
        errorCode: ErrorCode.NOT_FOUND,
      })
      const other = seedGeneration()
      await expect(service.select(other.id, sheetId)).rejects.toMatchObject({
        errorCode: ErrorCode.NOT_FOUND,
      })
    })
  })

  describe('confirm', () => {
    it('还没有设定图时返回 INVALID_STATE', async () => {
      const generation = seedGeneration({ productViewRound: 1 })
      await expect(service.confirm(generation.id)).rejects.toMatchObject({
        errorCode: ErrorCode.INVALID_STATE,
        message: expect.stringContaining('三视图设定图'),
      })
    })

    it('确认当前选用的设定图；之后切换版本自动退回未确认，切回后恢复', async () => {
      const { generation, sheetId } = await seedSelected()
      const confirmed = await service.confirm(generation.id)
      expect(confirmed.confirmed).toBe(true)
      expect(confirmed.confirmedAt).not.toBeNull()
      expect(generations.rows.get(generation.id)?.productViewsConfirmedIds).toEqual({
        sheet: sheetId,
      })

      const replacement = await seedSucceeded(generation.id)
      const changed = await service.select(generation.id, replacement.id)
      expect(changed.confirmed).toBe(false)

      const reverted = await service.select(generation.id, sheetId)
      expect(reverted.confirmed).toBe(true)
    })

    it('页面仍显示旧图时不确认其他标签页刚选用的新版本', async () => {
      const { generation, sheetId } = await seedSelected()
      const replacement = await seedSucceeded(generation.id)
      await service.select(generation.id, replacement.id)
      await expect(service.confirm(generation.id, { viewId: sheetId })).rejects.toThrow('已更换')
      expect(generations.rows.get(generation.id)?.productViewsConfirmedIds).toBeNull()
      const current = await service.confirm(generation.id, { viewId: replacement.id })
      expect(current.confirmed).toBe(true)
    })

    it('确认时版本号已被并发修改返回 INVALID_STATE', async () => {
      const { generation } = await seedSelected()
      jest.spyOn(generations, 'update').mockResolvedValueOnce({ affected: 0 })
      await expect(service.confirm(generation.id)).rejects.toMatchObject({
        errorCode: ErrorCode.INVALID_STATE,
      })
      expect(generations.rows.get(generation.id)?.productViewsConfirmedIds).toBeNull()
    })

    it('支持确认无需产品三视图，跳过后 confirmedSheet 返回 undefined，重新上传或选用后恢复设定图模式', async () => {
      const generation = seedGeneration()
      const skipped = await service.confirm(generation.id, { skipped: true })
      expect(skipped.confirmed).toBe(true)
      expect(skipped.skipped).toBe(true)
      await expect(
        service.confirmedSheet(generations.rows.get(generation.id)!),
      ).resolves.toBeUndefined()

      const uploaded = await service.upload(generation.id, IMAGE)
      expect(uploaded.skipped).toBeUndefined()
      expect(uploaded.confirmed).toBe(false)
      const reconfirmed = await service.confirm(generation.id, { viewId: uploaded.current!.id })
      expect(reconfirmed.confirmed).toBe(true)
      expect(reconfirmed.skipped).toBeUndefined()
      await expect(
        service.confirmedSheet(generations.rows.get(generation.id)!),
      ).resolves.toMatchObject({ extension: 'png' })
    })
  })

  describe('getImage', () => {
    it('没有存储 key 或存储中已不存在时返回 NOT_FOUND', async () => {
      const generation = seedGeneration()
      const pending = views.seed({ generationId: generation.id, storageKey: null })
      await expect(service.getImage(generation.id, pending.id)).rejects.toMatchObject({
        errorCode: ErrorCode.NOT_FOUND,
      })
      const lost = views.seed({
        generationId: generation.id,
        storageKey: 'gone.png',
        contentType: 'image/png',
      })
      await expect(service.getImage(generation.id, lost.id)).rejects.toMatchObject({
        errorCode: ErrorCode.NOT_FOUND,
      })
    })
  })

  describe('confirmedSheet', () => {
    it('未确认、确认后又改动选用或只有旧版三视角确认时抛出错误', async () => {
      const { generation, sheetId } = await seedSelected()
      await expect(service.confirmedSheet(generation)).rejects.toThrow('尚未确认')
      generation.productViewsConfirmedIds = { sheet: 'other' }
      await expect(service.confirmedSheet(generation)).rejects.toThrow('尚未确认')
      generation.productViewIds = { front: 'f', side: 's', back: 'b' } as never
      generation.productViewsConfirmedIds = { front: 'f', side: 's', back: 'b' } as never
      await expect(service.confirmedSheet(generation)).rejects.toThrow('尚未确认')
      expect(sheetId).toBeTruthy()
    })

    it('返回确认时选用的设定图的存储位置、内容哈希与扩展名', async () => {
      const { generation, sheetId } = await seedSelected()
      generation.productViewsConfirmedIds = { sheet: sheetId }
      await expect(service.confirmedSheet(generation)).resolves.toEqual({
        key: views.rows.get(sheetId)?.storageKey,
        sha256: sha256(PNG_BYTES),
        extension: 'png',
      })
    })

    it('确认的设定图已不存在或缺少哈希时抛出错误', async () => {
      const { generation, sheetId } = await seedSelected()
      generation.productViewsConfirmedIds = { sheet: sheetId }
      views.rows.get(sheetId)!.sha256 = null
      await expect(service.confirmedSheet(generation)).rejects.toThrow('信息不完整')
      views.rows.delete(sheetId)
      await expect(service.confirmedSheet(generation)).rejects.toThrow('设定图不存在')
    })
  })
})
