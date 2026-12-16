/**
 * @file 角色设定图生成任务测试
 * @description 验证角色设定图队列任务：正常生成后经素材库存入（标注 AI 生成、来源为角色设定图）并登记为成功，参考图与已确认设定图交给 Agent；版本号已变化的过期任务被跳过并标记失败；可重试的失败保留记录交给队列重试并在重试后成功；重试耗尽或不可重试错误时标记失败；Agent 返回非图片时直接失败。
 */
import { Logger } from '@nestjs/common'
import type { Job } from 'bullmq'
import {
  AssetAuthenticity,
  AssetSource,
  CharacterImageRole,
  CharacterImageStatus,
} from '@knowframe/shared'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { JobName } from '@enums/queue.enum'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { IntegrationError } from '@integrations/integration.error'
import { MockMediaProbeAdapter } from '@integrations/media-probe/adapters/mock.adapter'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import { encodeSolidPng } from '@utils/image.util'
import { FakeQueue, fakeConfig, InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import { AssetLibraryService } from '../asset-library.service'
import { CharacterLibraryService } from '../characters/character-library.service'
import { CharacterSheetJobService } from '../characters/character-sheet-job.service'
import type { CharacterSheetJobData } from '../characters/character-sheet.jobs'
import { CharacterSheetProcessor } from '../characters/character-sheet.processor'
import type { AssetEntity } from '../entities/asset.entity'
import type { CharacterImageEntity } from '../entities/character-image.entity'
import type { CharacterEntity } from '../entities/character.entity'

const WORKSPACE = '12745def-2687-4ee1-aa45-7364e4fbed53'
const PNG_A = encodeSolidPng(12, 8, [10, 20, 30])

const inWs = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(WORKSPACE, fn)

describe('CharacterSheetJobService', () => {
  let characters: InMemoryRepository<CharacterEntity>
  let images: InMemoryRepository<CharacterImageEntity>
  let assetRows: InMemoryRepository<AssetEntity>
  let assets: AssetLibraryService
  let queue: FakeQueue
  let library: CharacterLibraryService
  let agent: MockAgentAdapter
  let jobService: CharacterSheetJobService
  let processor: CharacterSheetProcessor

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    jest.spyOn(Logger.prototype, 'error').mockImplementation()
    characters = new InMemoryRepository<CharacterEntity>()
    images = new InMemoryRepository<CharacterImageEntity>()
    assetRows = new InMemoryRepository<AssetEntity>()
    queue = new FakeQueue()
    const storage = new MockStorageAdapter()
    assets = new AssetLibraryService(
      assetRows as never,
      storage,
      new MockMediaProbeAdapter(),
      characters as never,
      images as never,
    )
    library = new CharacterLibraryService(
      characters as never,
      images as never,
      assets,
      queue as never,
    )
    agent = new MockAgentAdapter()
    jobService = new CharacterSheetJobService(
      characters as never,
      images as never,
      assets,
      agent,
      storage,
      fakeConfig({ PRODUCT_VIEW_TIMEOUT_MS: 60_000 }) as never,
    )
    processor = new CharacterSheetProcessor(jobService)
  })

  afterEach(() => jest.restoreAllMocks())

  async function submit(
    note?: string,
  ): Promise<{ characterId: string; job: CharacterSheetJobData }> {
    const character = await inWs(() =>
      library.create({
        name: '小林',
        appearance: '短发',
        wardrobe: '蓝色工装',
        personality: '',
        speakingTone: '',
      }),
    )
    await inWs(() =>
      library.uploadImage(
        character.id,
        { buffer: PNG_A, size: PNG_A.length },
        { role: CharacterImageRole.FRONT },
      ),
    )
    await inWs(() => library.generateSheet(character.id, { note }))
    return { characterId: character.id, job: queue.jobs.at(-1)!.data as CharacterSheetJobData }
  }

  const queueJob = (data: CharacterSheetJobData, attemptsMade = 0): Job<CharacterSheetJobData> =>
    ({
      name: JobName.CHARACTER_SHEET_GENERATE,
      id: `${data.characterId}-sheet-${data.round}`,
      data,
      attemptsMade,
      opts: { attempts: 2 },
    }) as never

  const sheetRow = (round: number) => images.all().find(row => row.round === round)

  it('生成设定图后存入素材库并登记为成功，参考图交给 Agent，不自动确认', async () => {
    const { characterId, job } = await submit()
    const spy = jest.spyOn(agent, 'generateCharacterSheet')
    const result = await processor.process(queueJob(job))
    expect(result).toMatchObject({ characterId, skipped: false })
    const input = spy.mock.calls[0]![0]
    expect(input).toMatchObject({
      idempotencyKey: `${characterId}-sheet-1`,
      timeoutMs: 60_000,
      previousSheet: undefined,
      note: undefined,
    })
    expect(input.characterDescription).toContain('角色名称：小林')
    expect(input.characterDescription).toContain('服装与配饰：蓝色工装')
    expect(input.referenceImages).toHaveLength(1)

    const row = sheetRow(1)!
    expect(row).toMatchObject({ status: CharacterImageStatus.SUCCEEDED, engine: 'mock' })
    expect(assetRows.rows.get(row.assetId!)).toMatchObject({
      source: AssetSource.CHARACTER_VIEW,
      sourceGenerationId: null,
      sourceRef: characterId,
      authenticity: AssetAuthenticity.AI_GENERATED,
      name: '小林 设定图 第 1 版',
    })
    const character = await inWs(() => library.get(characterId))
    expect(character.images).toHaveLength(2)
    expect(character.confirmedSheetAssetId).toBeNull()
    expect(character.sheetGeneration).toMatchObject({ status: CharacterImageStatus.SUCCEEDED })
  })

  it('有修改意见时把已确认的设定图交给 Agent，参考图不重复使用它', async () => {
    const { characterId } = await submit()
    const front = images.all().find(row => row.round === null)!
    await inWs(() => library.confirmSheet(characterId, { imageId: front.id }))
    queue.states.set(`${characterId}-sheet-1`, 'completed')
    await inWs(() => library.generateSheet(characterId, { note: '换成红色外套' }))
    const job = queue.jobs.at(-1)!.data as CharacterSheetJobData
    const spy = jest.spyOn(agent, 'generateCharacterSheet')
    await processor.process(queueJob(job))
    expect(spy.mock.calls[0]![0]).toMatchObject({ note: '换成红色外套', referenceImages: [] })
    expect(spy.mock.calls[0]![0].previousSheet?.bytes.equals(PNG_A)).toBe(true)
  })

  it('版本号已变化的过期任务被跳过，本轮未完成的记录标记为已取代', async () => {
    const { characterId, job } = await submit()
    characters.rows.get(characterId)!.sheetRound = 2
    const spy = jest.spyOn(agent, 'generateCharacterSheet')
    await expect(processor.process(queueJob(job))).resolves.toMatchObject({ skipped: true })
    expect(spy).not.toHaveBeenCalled()
    expect(sheetRow(1)).toMatchObject({
      status: CharacterImageStatus.FAILED,
      error: '已被新的设定图生成取代',
    })
  })

  it('可重试的失败交给队列重试，重试成功后登记为成功', async () => {
    const { job } = await submit()
    jest
      .spyOn(agent, 'generateCharacterSheet')
      .mockRejectedValueOnce(new IntegrationError('agent', '生图超时', true))
    const first = queueJob(job)
    const error = await processor.process(first).catch((caught: Error) => caught)
    expect(error).toBeInstanceOf(IntegrationError)
    await processor.onFailed({ ...first, attemptsMade: 1 } as never, error as Error)
    expect(sheetRow(1)?.status).toBe(CharacterImageStatus.RUNNING)

    await expect(processor.process(queueJob(job, 1))).resolves.toMatchObject({ skipped: false })
    expect(sheetRow(1)?.status).toBe(CharacterImageStatus.SUCCEEDED)
  })

  it('重试耗尽或不可重试错误时标记失败', async () => {
    const { characterId, job } = await submit()
    jest
      .spyOn(agent, 'generateCharacterSheet')
      .mockRejectedValue(new IntegrationError('agent', '生图超时', true))
    for (const attemptsMade of [0, 1]) {
      const current = queueJob(job, attemptsMade)
      const error = (await processor.process(current).catch((caught: Error) => caught)) as Error
      await processor.onFailed({ ...current, attemptsMade: attemptsMade + 1 } as never, error)
    }
    expect(sheetRow(1)).toMatchObject({ status: CharacterImageStatus.FAILED, error: '生图超时' })
    expect((await inWs(() => library.get(characterId))).sheetGeneration).toMatchObject({
      status: CharacterImageStatus.FAILED,
      running: false,
    })

    queue.states.set(`${characterId}-sheet-1`, 'failed')
    await inWs(() => library.generateSheet(characterId, {}))
    const next = queue.jobs.at(-1)!.data as CharacterSheetJobData
    jest
      .spyOn(agent, 'generateCharacterSheet')
      .mockRejectedValueOnce(new IntegrationError('agent', '未配置生图引擎', false))
    const error = (await processor
      .process(queueJob(next))
      .catch((caught: Error) => caught)) as Error
    expect(error.name).toBe('UnrecoverableError')
    await processor.onFailed({ ...queueJob(next), attemptsMade: 1 } as never, error)
    expect(sheetRow(2)).toMatchObject({
      status: CharacterImageStatus.FAILED,
      error: '未配置生图引擎',
    })
  })

  it('Agent 返回的不是图片时直接标记失败，不存入素材库', async () => {
    const { job } = await submit()
    jest.spyOn(agent, 'generateCharacterSheet').mockResolvedValueOnce({
      image: { bytes: Buffer.from('not an image'), extension: 'png' },
      engine: 'mock',
      durationMs: 1,
    })
    const before = assetRows.rows.size
    await expect(processor.process(queueJob(job))).resolves.toMatchObject({ skipped: true })
    expect(sheetRow(1)?.status).toBe(CharacterImageStatus.FAILED)
    expect(assetRows.rows.size).toBe(before)
  })
})
