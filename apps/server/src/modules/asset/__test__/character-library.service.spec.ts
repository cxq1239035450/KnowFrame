/**
 * @file 角色卡服务测试
 * @description 验证角色的创建、重名校验（归档后可重名、恢复时重新检查）、搜索与修改；图片上传（经素材库存入、同内容去重）、从素材库添加、调整顺序、确认设定图与删除时清空确认、数量上限；提交设定图生成（版本号加 1、先登记再投递、确定性 jobId、生成中拒绝重复提交、投递失败标记失败、旧失败记录清理）；以及素材库服务为视频模块提供的选用角色校验与角色设定读取。
 */
import { Logger } from '@nestjs/common'
import {
  AssetStatus,
  CHARACTER_MAX_IMAGES,
  CharacterImageOrigin,
  CharacterImageRole,
  CharacterImageStatus,
  CharacterStatus,
  ErrorCode,
} from '@knowframe/shared'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { JobName } from '@enums/queue.enum'
import { MockMediaProbeAdapter } from '@integrations/media-probe/adapters/mock.adapter'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import { encodeSolidPng } from '@utils/image.util'
import { FakeQueue, InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import { AssetLibraryService } from '../asset-library.service'
import { CharacterLibraryService } from '../characters/character-library.service'
import type { AssetEntity } from '../entities/asset.entity'
import type { CharacterImageEntity } from '../entities/character-image.entity'
import type { CharacterEntity } from '../entities/character.entity'

const WORKSPACE = '12745def-2687-4ee1-aa45-7364e4fbed53'
const PNG_A = encodeSolidPng(12, 8, [10, 20, 30])
const PNG_B = encodeSolidPng(16, 16, [80, 90, 100])
const PNG_C = encodeSolidPng(20, 10, [5, 6, 7])
const MISSING = '00000000-0000-4000-8000-000000000099'

const inWs = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(WORKSPACE, fn)
const file = (buffer: Buffer): { buffer: Buffer; size: number } => ({ buffer, size: buffer.length })
const traits = { appearance: '', wardrobe: '', personality: '', speakingTone: '' }

describe('CharacterLibraryService', () => {
  let characters: InMemoryRepository<CharacterEntity>
  let images: InMemoryRepository<CharacterImageEntity>
  let assetRows: InMemoryRepository<AssetEntity>
  let assets: AssetLibraryService
  let queue: FakeQueue
  let service: CharacterLibraryService

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    characters = new InMemoryRepository<CharacterEntity>()
    images = new InMemoryRepository<CharacterImageEntity>()
    assetRows = new InMemoryRepository<AssetEntity>()
    queue = new FakeQueue()
    assets = new AssetLibraryService(
      assetRows as never,
      new MockStorageAdapter(),
      new MockMediaProbeAdapter(),
      characters as never,
      images as never,
    )
    service = new CharacterLibraryService(
      characters as never,
      images as never,
      assets,
      queue as never,
    )
  })

  afterEach(() => jest.restoreAllMocks())

  const create = (name: string, extra: Partial<typeof traits> = {}) =>
    inWs(() => service.create({ name, ...traits, ...extra }))

  it('创建与修改角色：可用角色不能重名，归档后可重名，恢复时重新检查', async () => {
    const first = await create('小林', { appearance: '短发，圆脸' })
    expect(first).toMatchObject({
      name: '小林',
      appearance: '短发，圆脸',
      status: CharacterStatus.ACTIVE,
      voiceId: null,
      images: [],
      coverUrl: null,
      confirmedSheetAssetId: null,
      sheetGeneration: null,
    })
    await expect(create('小林')).rejects.toMatchObject({ errorCode: ErrorCode.INVALID_STATE })

    await inWs(() => service.update(first.id, { status: CharacterStatus.ARCHIVED }))
    const second = await create('小林')
    await expect(
      inWs(() => service.update(first.id, { status: CharacterStatus.ACTIVE })),
    ).rejects.toMatchObject({ errorCode: ErrorCode.INVALID_STATE })
    await expect(inWs(() => service.update(second.id, { name: '小林' }))).resolves.toMatchObject({
      name: '小林',
    })

    const updated = await inWs(() =>
      service.update(second.id, { wardrobe: '蓝色工装', voiceId: 'voice-1' }),
    )
    expect(updated).toMatchObject({ wardrobe: '蓝色工装', voiceId: 'voice-1' })
    expect((await inWs(() => service.update(second.id, { voiceId: null }))).voiceId).toBeNull()

    await create('王工')
    const active = await inWs(() =>
      service.list({ page: 1, pageSize: 20, status: CharacterStatus.ACTIVE, keyword: '林' }),
    )
    expect(active.items.map(item => item.id)).toEqual([second.id])
    const archived = await inWs(() =>
      service.list({ page: 1, pageSize: 20, status: CharacterStatus.ARCHIVED }),
    )
    expect(archived.items.map(item => item.id)).toEqual([first.id])
    await expect(inWs(() => service.get(MISSING))).rejects.toMatchObject({
      errorCode: ErrorCode.NOT_FOUND,
    })
  })

  it('图片经素材库存入并去重，可从素材库添加、调整顺序、确认与删除', async () => {
    const character = await create('小林')
    const uploaded = await inWs(() =>
      service.uploadImage(character.id, file(PNG_A), { role: CharacterImageRole.FRONT }),
    )
    expect(uploaded.images).toHaveLength(1)
    const front = uploaded.images[0]!
    expect(front).toMatchObject({
      role: CharacterImageRole.FRONT,
      origin: CharacterImageOrigin.UPLOAD,
      status: CharacterImageStatus.SUCCEEDED,
      round: null,
    })
    expect(front.mediaUrl).toContain(`/assets/${front.assetId}/media`)
    expect(uploaded.coverUrl).toBe(front.mediaUrl)
    expect(assetRows.rows.get(front.assetId!)).toMatchObject({ name: '小林 正面', tags: ['角色'] })

    const again = await inWs(() =>
      service.uploadImage(character.id, file(PNG_A), { role: CharacterImageRole.EXTRA }),
    )
    expect(again.images).toHaveLength(1)

    const { asset } = await inWs(() => assets.upload(file(PNG_B), { name: '工装照' }))
    const added = await inWs(() =>
      service.addFromAsset(character.id, { assetId: asset.id, role: CharacterImageRole.EXTRA }),
    )
    expect(added.images.map(image => image.assetId)).toEqual([front.assetId, asset.id])
    expect(added.images[1]?.origin).toBe(CharacterImageOrigin.LIBRARY)
    expect(assetRows.rows.get(asset.id)?.usageCount).toBe(1)

    const second = added.images[1]!
    const reordered = await inWs(() =>
      service.updateImage(character.id, second.id, { sortOrder: 0, role: CharacterImageRole.SIDE }),
    )
    expect(reordered.images.map(image => image.id)).toEqual([second.id, front.id])
    expect(reordered.images[0]?.role).toBe(CharacterImageRole.SIDE)

    const confirmed = await inWs(() => service.confirmSheet(character.id, { imageId: front.id }))
    expect(confirmed.confirmedSheetAssetId).toBe(front.assetId)
    expect(confirmed.coverUrl).toBe(front.mediaUrl)

    const removed = await inWs(() => service.removeImage(character.id, front.id))
    expect(removed.images.map(image => image.id)).toEqual([second.id])
    expect(removed.confirmedSheetAssetId).toBeNull()
    expect(assetRows.rows.get(front.assetId!)?.status).toBe(AssetStatus.ACTIVE)

    await expect(
      inWs(() => service.confirmSheet(character.id, { imageId: MISSING })),
    ).rejects.toMatchObject({ errorCode: ErrorCode.NOT_FOUND })
  })

  it(`每个角色最多 ${CHARACTER_MAX_IMAGES} 张图片，归档角色不能添加图片`, async () => {
    const character = await create('小林')
    for (let i = 0; i < CHARACTER_MAX_IMAGES; i++)
      images.seed({
        characterId: character.id,
        assetId: `00000000-0000-4000-8000-00000000000${i}`,
        role: CharacterImageRole.EXTRA,
        origin: CharacterImageOrigin.UPLOAD,
        status: CharacterImageStatus.SUCCEEDED,
        sortOrder: i,
        round: null,
      })
    await expect(
      inWs(() =>
        service.uploadImage(character.id, file(PNG_C), { role: CharacterImageRole.EXTRA }),
      ),
    ).rejects.toMatchObject({ errorCode: ErrorCode.INVALID_STATE })
    expect(assetRows.rows.size).toBe(0)
    await expect(inWs(() => service.generateSheet(character.id, {}))).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
    })

    const other = await create('王工')
    await inWs(() => service.update(other.id, { status: CharacterStatus.ARCHIVED }))
    await expect(
      inWs(() => service.uploadImage(other.id, file(PNG_C), { role: CharacterImageRole.EXTRA })),
    ).rejects.toThrow('已归档')
  })

  it('提交设定图生成：先登记再投递，生成中拒绝重复提交，结束后可重新生成', async () => {
    const character = await create('小林')
    const submitted = await inWs(() => service.generateSheet(character.id, { note: '更年轻' }))
    expect(queue.add).toHaveBeenCalledWith(
      JobName.CHARACTER_SHEET_GENERATE,
      { characterId: character.id, round: 1, workspaceId: WORKSPACE },
      expect.objectContaining({ jobId: `${character.id}-sheet-1`, attempts: 2 }),
    )
    expect(submitted.sheetGeneration).toMatchObject({
      round: 1,
      status: CharacterImageStatus.PENDING,
      note: '更年轻',
      running: true,
    })
    expect(submitted.images).toEqual([])
    expect(characters.rows.get(character.id)?.sheetRound).toBe(1)

    await expect(inWs(() => service.generateSheet(character.id, {}))).rejects.toThrow('生成中')
    const pending = images.all()[0]!
    await expect(inWs(() => service.removeImage(character.id, pending.id))).rejects.toThrow(
      '正在生成',
    )

    // 队列任务已结束但记录未完成（如 worker 异常退出），允许重新生成并取代旧记录
    queue.states.set(`${character.id}-sheet-1`, 'failed')
    const interrupted = await inWs(() => service.get(character.id))
    expect(interrupted.sheetGeneration).toMatchObject({ round: 1, running: false })
    const retried = await inWs(() => service.generateSheet(character.id, {}))
    expect(retried.sheetGeneration).toMatchObject({ round: 2, running: true, note: null })
    expect(images.all().map(row => row.round)).toEqual([2])

    queue.states.set(`${character.id}-sheet-2`, 'failed')
    queue.add.mockRejectedValueOnce(new Error('redis down'))
    await expect(inWs(() => service.generateSheet(character.id, {}))).rejects.toThrow('redis down')
    expect(images.all().find(row => row.round === 3)).toMatchObject({
      status: CharacterImageStatus.FAILED,
      error: '下发任务失败：redis down',
    })
  })

  it('素材库服务按选择顺序校验选用的角色，并读取角色最新设定与主图', async () => {
    const lin = await create('小林', { appearance: '短发' })
    const wang = await create('王工')
    const zhao = await create('老赵')
    await expect(inWs(() => assets.pickCharacters([wang.id, lin.id]))).resolves.toEqual([
      { id: wang.id, name: '王工' },
      { id: lin.id, name: '小林' },
    ])
    await expect(inWs(() => assets.pickCharacters([MISSING]))).rejects.toMatchObject({
      errorCode: ErrorCode.NOT_FOUND,
    })
    await inWs(() => service.update(zhao.id, { status: CharacterStatus.ARCHIVED }))
    await expect(inWs(() => assets.pickCharacters([zhao.id]))).rejects.toThrow('已归档')

    await inWs(() => service.uploadImage(lin.id, file(PNG_A), { role: CharacterImageRole.FRONT }))
    const withSheet = await inWs(() =>
      service.uploadImage(lin.id, file(PNG_B), { role: CharacterImageRole.SHEET }),
    )
    const sheet = withSheet.images[1]!
    await inWs(() => service.confirmSheet(lin.id, { imageId: sheet.id }))
    await inWs(() => service.uploadImage(wang.id, file(PNG_C), { role: CharacterImageRole.FRONT }))
    const wangAsset = images.all().find(row => row.characterId === wang.id)!.assetId!
    await inWs(() => assets.update(wangAsset, { status: AssetStatus.ARCHIVED }))

    const briefs = await inWs(() => assets.characterBriefs([lin.id, MISSING, wang.id, zhao.id]))
    expect(briefs.map(brief => brief.name)).toEqual(['小林', '王工', '老赵'])
    expect(briefs[0]).toMatchObject({ appearance: '短发', image: { id: sheet.assetId } })
    expect(briefs[1]?.image).toBeNull()
    expect(briefs[2]?.image).toBeNull()
  })
})
