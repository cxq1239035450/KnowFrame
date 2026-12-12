/**
 * @file 产品三视图设定图生成执行服务测试
 * @description 用 mock Agent、mock 存储与内存仓储验证设定图队列任务的执行：正常完成时写入存储、登记并自动选用，带用户产品照片与当前选用的设定图作为调整基础，Agent 返回非图片时记为失败，整体失败时标记本轮未完成的设定图并抛出错误，过期任务跳过并标记失败。
 */
import { Logger } from '@nestjs/common'
import { ProductViewSource, ProductViewStatus } from '@knowframe/shared'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import { sha256 } from '@utils/hash.util'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { VideoProductViewEntity } from '../entities/video-product-view.entity'
import { ProductViewJobService } from '../views/product-view-job.service'
import { fakeConfig, InMemoryRepository, PNG_BYTES } from './video-studio.fakes'

describe('ProductViewJobService', () => {
  let generations: InMemoryRepository<VideoGenerationEntity>
  let views: InMemoryRepository<VideoProductViewEntity>
  let agent: MockAgentAdapter
  let storage: MockStorageAdapter
  let jobs: ProductViewJobService

  const seedGeneration = (overrides: Partial<VideoGenerationEntity> = {}): VideoGenerationEntity =>
    generations.seed({
      inputText: '新品耳机',
      title: '耳机',
      imageDescription: '黑色耳机',
      imageKey: null,
      productViewIds: {},
      productViewsConfirmedIds: null,
      productViewsConfirmedAt: null,
      productViewRound: 1,
      ...overrides,
    })

  const seedPending = (
    generationId: string,
    round: number,
    note: string | null = null,
  ): VideoProductViewEntity =>
    views.seed({
      generationId,
      view: 'sheet',
      source: ProductViewSource.GENERATED,
      round,
      status: ProductViewStatus.PENDING,
      storageKey: null,
      contentType: null,
      sha256: null,
      note,
      engine: null,
      error: null,
    })

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    jest.spyOn(Logger.prototype, 'error').mockImplementation()
    generations = new InMemoryRepository<VideoGenerationEntity>()
    views = new InMemoryRepository<VideoProductViewEntity>()
    agent = new MockAgentAdapter()
    storage = new MockStorageAdapter()
    jobs = new ProductViewJobService(
      generations as never,
      views as never,
      agent,
      storage,
      fakeConfig({ PRODUCT_VIEW_TIMEOUT_MS: 5_000 }),
    )
  })

  afterEach(() => jest.restoreAllMocks())

  it('正常完成：设定图写入存储并登记为成功，自动替换为当前选用', async () => {
    const generation = seedGeneration()
    const item = seedPending(generation.id, 1)
    const call = jest.spyOn(agent, 'generateProductViews')

    const result = await jobs.run({ generationId: generation.id, round: 1 }, 'job-1')

    expect(result).toEqual({ generationId: generation.id, skipped: false, sheetId: item.id })
    expect(call).toHaveBeenCalledWith({
      idempotencyKey: 'job-1',
      productDescription: '视频标题：耳机\n用户文案：新品耳机\n参考图片描述：黑色耳机',
      productImage: undefined,
      previousSheet: undefined,
      note: undefined,
      timeoutMs: 5_000,
    })
    const row = views.rows.get(item.id)
    const key = `video-studio/generations/${generation.id}/views/${item.id}.png`
    expect(row).toMatchObject({
      status: ProductViewStatus.SUCCEEDED,
      storageKey: key,
      contentType: 'image/png',
      engine: 'mock',
      error: null,
    })
    const stored = await storage.get(key)
    expect(stored).not.toBeNull()
    expect(row?.sha256).toBe(sha256(stored ?? Buffer.alloc(0)))
    expect(generations.rows.get(generation.id)?.productViewIds).toEqual({ sheet: item.id })
  })

  it('重新生成时带上用户产品照片、修改意见与当前选用的设定图作为调整基础', async () => {
    await storage.put({ key: 'input.png', body: PNG_BYTES, contentType: 'image/png' })
    await storage.put({ key: 'sheet.png', body: PNG_BYTES, contentType: 'image/png' })
    const generation = seedGeneration({ imageKey: 'input.png', productViewRound: 2 })
    const previous = views.seed({
      generationId: generation.id,
      status: ProductViewStatus.SUCCEEDED,
      storageKey: 'sheet.png',
    })
    generations.rows.get(generation.id)!.productViewIds = { sheet: previous.id }
    const item = seedPending(generation.id, 2, '背景更亮')
    const call = jest.spyOn(agent, 'generateProductViews')

    const result = await jobs.run({ generationId: generation.id, round: 2 }, 'job-2')

    expect(result.sheetId).toBe(item.id)
    expect(call).toHaveBeenCalledWith(
      expect.objectContaining({
        note: '背景更亮',
        productImage: { bytes: PNG_BYTES, extension: 'png' },
        previousSheet: { bytes: PNG_BYTES, extension: 'png' },
      }),
    )
    expect(generations.rows.get(generation.id)?.productViewIds).toEqual({ sheet: item.id })
  })

  it('Agent 返回的不是图片时把该轮设定图记为失败，不改变选用', async () => {
    const generation = seedGeneration({ productViewIds: { sheet: 'kept' } })
    const item = seedPending(generation.id, 1)
    jest.spyOn(agent, 'generateProductViews').mockResolvedValue({
      image: { bytes: Buffer.from('not an image'), extension: 'png' },
      engine: 'agy',
      durationMs: 10,
    })

    const result = await jobs.run({ generationId: generation.id, round: 1 }, 'job-1')

    expect(result).toEqual({ generationId: generation.id, skipped: false, sheetId: null })
    expect(views.rows.get(item.id)).toMatchObject({
      status: ProductViewStatus.FAILED,
      error: expect.stringContaining('不是 PNG、JPEG 或 WebP'),
      storageKey: null,
    })
    expect(generations.rows.get(generation.id)?.productViewIds).toEqual({ sheet: 'kept' })
  })

  it('Agent 失败时把本轮未完成的设定图标记失败并抛出错误，不改变选用', async () => {
    const generation = seedGeneration({ productViewIds: { sheet: 'kept' } })
    const item = seedPending(generation.id, 1)
    jest.spyOn(agent, 'generateProductViews').mockRejectedValue(new Error('agy 超时'))

    await expect(jobs.run({ generationId: generation.id, round: 1 }, 'job-1')).rejects.toThrow(
      'agy 超时',
    )
    expect(views.rows.get(item.id)).toMatchObject({
      status: ProductViewStatus.FAILED,
      error: 'agy 超时',
    })
    expect(generations.rows.get(generation.id)?.productViewIds).toEqual({ sheet: 'kept' })
  })

  it('用户产品照片已丢失时同样按整体失败处理', async () => {
    const generation = seedGeneration({ imageKey: 'gone.png' })
    const item = seedPending(generation.id, 1)
    const call = jest.spyOn(agent, 'generateProductViews')
    await expect(jobs.run({ generationId: generation.id, round: 1 }, 'job-1')).rejects.toThrow(
      '图片不存在',
    )
    expect(call).not.toHaveBeenCalled()
    expect(views.rows.get(item.id)?.status).toBe(ProductViewStatus.FAILED)
  })

  it('版本号已变化的过期任务跳过，把该轮未完成的设定图标记失败', async () => {
    const generation = seedGeneration({ productViewRound: 2 })
    const stale = seedPending(generation.id, 1)
    const current = seedPending(generation.id, 2)
    const call = jest.spyOn(agent, 'generateProductViews')

    const result = await jobs.run({ generationId: generation.id, round: 1 }, 'job-1')

    expect(result).toEqual({ generationId: generation.id, skipped: true, sheetId: null })
    expect(call).not.toHaveBeenCalled()
    expect(views.rows.get(stale.id)).toMatchObject({
      status: ProductViewStatus.FAILED,
      error: '已被新的三视图操作取代',
    })
    expect(views.rows.get(current.id)?.status).toBe(ProductViewStatus.PENDING)
  })

  it('生成任务不存在或本轮没有未完成的设定图时跳过', async () => {
    const call = jest.spyOn(agent, 'generateProductViews')
    expect(await jobs.run({ generationId: 'missing', round: 1 }, 'job-1')).toMatchObject({
      skipped: true,
    })
    const generation = seedGeneration()
    expect(await jobs.run({ generationId: generation.id, round: 1 }, 'job-1')).toMatchObject({
      skipped: true,
    })
    expect(call).not.toHaveBeenCalled()
  })

  it('执行期间被新的三视图操作取代时不覆盖新的选用', async () => {
    const generation = seedGeneration()
    seedPending(generation.id, 1)
    const generate = agent.generateProductViews.bind(agent)
    jest.spyOn(agent, 'generateProductViews').mockImplementation(async input => {
      const row = generations.rows.get(generation.id)!
      row.productViewRound = 2
      row.productViewIds = { sheet: 'newer' }
      return generate(input)
    })

    await jobs.run({ generationId: generation.id, round: 1 }, 'job-1')

    expect(generations.rows.get(generation.id)?.productViewIds).toEqual({ sheet: 'newer' })
  })
})
