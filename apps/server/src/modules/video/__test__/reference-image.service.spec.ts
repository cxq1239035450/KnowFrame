/**
 * @file 视频参考图服务测试
 * @description 用内存仓储与 mock 存储验证首帧图与参考图的上传校验（大小、格式、数量上限）、首帧图只保留最新一张、名称的上传与修改、删除只删记录不删存储图片、从素材库添加与存入素材库、审核说明中的素材来源与素材拓展需求说明，以及渲染读取的存储位置与哈希；不连接数据库与外部存储。
 */
import {
  AssetAuthenticity,
  AssetSource,
  AssetStatus,
  ErrorCode,
  VideoGenerationStatus,
  VIDEO_MAX_IMAGE_BYTES,
  VIDEO_MAX_REFERENCE_IMAGES,
  VideoReferenceRole,
} from '@knowframe/shared'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { MockMediaProbeAdapter } from '@integrations/media-probe/adapters/mock.adapter'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import { AssetLibraryService } from '@modules/asset/asset-library.service'
import type { AssetEntity } from '@modules/asset/entities/asset.entity'
import { sha256 } from '@utils/hash.util'
import { InMemoryRepository as AssetRepository } from '@utils/__test__/in-memory.fakes'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { VideoMaterialNeedEntity } from '../entities/video-material-need.entity'
import type { VideoReferenceImageEntity } from '../entities/video-reference-image.entity'
import { VideoStudioActivityService } from '../studio/video-studio-activity.service'
import { ReferenceImageService } from '../references/reference-image.service'
import { FakeQueue, InMemoryRepository, PNG_BYTES } from './video-studio.fakes'

const upload = (size = PNG_BYTES.length): { buffer: Buffer; size: number } => ({
  buffer: PNG_BYTES,
  size,
})

const WORKSPACE = '12745def-2687-4ee1-aa45-7364e4fbed53'

describe('ReferenceImageService', () => {
  let assetRows: AssetRepository<AssetEntity>
  let assets: AssetLibraryService
  let generations: InMemoryRepository<VideoGenerationEntity>
  let images: InMemoryRepository<VideoReferenceImageEntity>
  let needs: InMemoryRepository<VideoMaterialNeedEntity>
  let storage: MockStorageAdapter
  let service: ReferenceImageService
  let clipQueue: FakeQueue
  let generation: VideoGenerationEntity

  beforeEach(() => {
    generations = new InMemoryRepository<VideoGenerationEntity>()
    images = new InMemoryRepository<VideoReferenceImageEntity>()
    needs = new InMemoryRepository<VideoMaterialNeedEntity>()
    storage = new MockStorageAdapter()
    clipQueue = new FakeQueue()
    assetRows = new AssetRepository<AssetEntity>()
    assets = new AssetLibraryService(
      assetRows as never,
      storage,
      new MockMediaProbeAdapter(),
      new AssetRepository() as never,
      new AssetRepository() as never,
    )
    service = new ReferenceImageService(
      generations as never,
      images as never,
      storage,
      new VideoStudioActivityService(
        new FakeQueue() as never,
        clipQueue as never,
        new FakeQueue() as never,
      ),
      assets,
      needs as never,
    )
    generation = generations.seed({})
  })

  it('执行中不可改图，上传时其他页面已提交新任务也不能改写参考图', async () => {
    const id = generation.id
    generation.status = VideoGenerationStatus.RENDERING
    generation.attempt = 1
    clipQueue.states.set(id + '-render-1', 'waiting')
    await expect(service.upload(id, VideoReferenceRole.REFERENCE, upload())).rejects.toThrow(
      '正在进行',
    )
    await expect(service.remove(id, 'a')).rejects.toThrow('正在进行')
    clipQueue.states.clear()
    jest.spyOn(storage, 'put').mockImplementationOnce(async ({ key }) => {
      generation.attempt++
      return { key }
    })
    await expect(service.upload(id, VideoReferenceRole.REFERENCE, upload())).rejects.toThrow(
      '任务已更新',
    )
    expect(images.rows.size).toBe(0)
  })

  it('上传参考图：写入存储、按上传时间正序返回并给出图片地址', async () => {
    const first = await service.upload(generation.id, VideoReferenceRole.REFERENCE, upload())
    const second = await service.upload(generation.id, VideoReferenceRole.REFERENCE, upload())

    expect(second.references).toHaveLength(2)
    expect(second.references.map(row => row.id)).toEqual(
      first.references.map(row => row.id).concat(second.references[1]!.id),
    )
    const row = [...images.rows.values()][0]!
    expect(await storage.get(row.storageKey)).toEqual(PNG_BYTES)
    expect(row.storageKey).toBe(`video-studio/references/${generation.id}/${row.id}.png`)
    expect(second.references[0]?.imageUrl).toBe(
      `/api/v1/video-generations/${generation.id}/reference-images/${row.id}/image`,
    )
    expect(await service.getImage(generation.id, row.id)).toEqual({
      key: row.storageKey,
      contentType: 'image/png',
      size: PNG_BYTES.length,
    })
  })

  it('上传时可带名称，改名与清除名称只改记录，任务执行中也可改名', async () => {
    const set = await service.upload(
      generation.id,
      VideoReferenceRole.REFERENCE,
      upload(),
      '阀门正面',
    )
    const imageId = set.references[0]!.id
    expect(set.references[0]?.name).toBe('阀门正面')
    expect(
      (await service.upload(generation.id, VideoReferenceRole.REFERENCE, upload(), ''))
        .references[1]?.name,
    ).toBeNull()
    generation.status = VideoGenerationStatus.RENDERING
    clipQueue.states.set(generation.id + '-render-0', 'waiting')
    const renamed = await service.rename(generation.id, imageId, '阀门侧面')
    expect(renamed.references.map(row => row.name)).toEqual(['阀门侧面', null])
    expect(await service.loadNotes(generation.id)).toEqual(
      new Map([[imageId, { name: '阀门侧面' }]]),
    )
    expect((await service.rename(generation.id, imageId, '')).references[0]?.name).toBeNull()
    expect(await service.loadNotes(generation.id)).toEqual(new Map())
    await expect(
      service.rename(generation.id, '00000000-0000-4000-8000-000000000000', 'x'),
    ).rejects.toMatchObject({ errorCode: ErrorCode.NOT_FOUND })
    await expect(service.rename(generations.seed({}).id, imageId, 'x')).rejects.toMatchObject({
      errorCode: ErrorCode.NOT_FOUND,
    })
  })

  it('缺少图片、超过大小上限或不是 PNG/JPEG/WebP 时返回 VALIDATION_FAILED', async () => {
    const failed = { errorCode: ErrorCode.VALIDATION_FAILED }
    await expect(service.upload(generation.id, VideoReferenceRole.REFERENCE)).rejects.toMatchObject(
      failed,
    )
    await expect(
      service.upload(
        generation.id,
        VideoReferenceRole.REFERENCE,
        upload(VIDEO_MAX_IMAGE_BYTES + 1),
      ),
    ).rejects.toMatchObject(failed)
    await expect(
      service.upload(generation.id, VideoReferenceRole.REFERENCE, {
        buffer: Buffer.from('not an image'),
        size: 12,
      }),
    ).rejects.toMatchObject(failed)
    expect(images.rows.size).toBe(0)
  })

  it('超过任务上限的参考图返回 INVALID_STATE 且不入库', async () => {
    for (let index = 0; index < VIDEO_MAX_REFERENCE_IMAGES; index++) {
      await service.upload(generation.id, VideoReferenceRole.REFERENCE, upload())
    }
    await expect(
      service.upload(generation.id, VideoReferenceRole.REFERENCE, upload()),
    ).rejects.toMatchObject({ errorCode: ErrorCode.INVALID_STATE })
    expect(images.rows.size).toBe(VIDEO_MAX_REFERENCE_IMAGES)
  })

  it('首帧图只保留最新一张，再次上传替换记录但保留存储中的图片', async () => {
    const first = await service.upload(generation.id, VideoReferenceRole.FIRST_FRAME, upload())
    const replaced = await service.upload(generation.id, VideoReferenceRole.FIRST_FRAME, upload())

    expect(replaced.firstFrame).not.toBeNull()
    expect(replaced.firstFrame?.id).not.toBe(first.firstFrame?.id)
    expect((await service.loadForRender(generation)).firstFrame).toBeDefined()
    const rows = [...images.rows.values()]
    expect(rows).toHaveLength(1)
    expect(rows[0]?.id).toBe(replaced.firstFrame?.id)
    expect(
      await storage.get(`video-studio/references/${generation.id}/${first.firstFrame?.id}.png`),
    ).toEqual(PNG_BYTES)
  })

  it('删除只删除记录，存储中的图片保留；删除不存在的图片返回 NOT_FOUND', async () => {
    const set = await service.upload(generation.id, VideoReferenceRole.REFERENCE, upload())
    const imageId = set.references[0]!.id
    const after = await service.remove(generation.id, imageId)
    expect(after.references).toHaveLength(0)
    expect(await storage.get(`video-studio/references/${generation.id}/${imageId}.png`)).toEqual(
      PNG_BYTES,
    )
    await expect(service.remove(generation.id, imageId)).rejects.toMatchObject({
      errorCode: ErrorCode.NOT_FOUND,
    })
    await expect(service.getImage(generation.id, imageId)).rejects.toMatchObject({
      errorCode: ErrorCode.NOT_FOUND,
    })
  })

  it('渲染读取：首帧图与参考图给出存储位置与内容哈希，没有首帧图时不带 firstFrame', async () => {
    const current = await service.upload(generation.id, VideoReferenceRole.REFERENCE, upload())
    await service.upload(generation.id, VideoReferenceRole.FIRST_FRAME, upload())
    const other = generations.seed({})
    await service.upload(other.id, VideoReferenceRole.REFERENCE, upload())

    const withFrame = await service.loadForRender(generation)
    expect(withFrame.referenceIds).toEqual([current.references[0]!.id])
    expect(withFrame.references).toHaveLength(1)
    expect(withFrame.references[0]).toEqual({
      key: expect.stringContaining(`video-studio/references/${generation.id}/`),
      sha256: sha256(PNG_BYTES),
      extension: 'png',
    })
    expect(withFrame.firstFrame?.sha256).toBe(sha256(PNG_BYTES))

    const empty = await service.loadForRender(generations.seed({}))
    expect(empty).toEqual({ references: [] })
  })

  it('批量查询保留分组、顺序和空素材，不逐个查询', async () => {
    const other = generations.seed({})
    const first = generation.id
    const second = other.id
    await service.upload(first, VideoReferenceRole.FIRST_FRAME, upload())
    await service.upload(first, VideoReferenceRole.REFERENCE, upload())
    await service.upload(first, VideoReferenceRole.REFERENCE, upload())
    const expected = await service.loadForRender(generation)
    const read = jest.spyOn(images, 'find')
    expect(await service.loadForRenderMany([])).toEqual(new Map())
    const batch = await service.loadForRenderMany([first, second])
    expect(batch.get(first)).toEqual(expected)
    expect(batch.get(second)).toEqual({ references: [] })
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('从素材库添加：引用素材的存储文件，未填名称时沿用素材名称，并记录取用', async () => {
    const { asset } = await runInWorkspace(WORKSPACE, () =>
      assets.upload(upload(), { name: '展厅实拍阀门', authenticity: AssetAuthenticity.REAL_PHOTO }),
    )
    const set = await service.attachFromAsset(generation.id, {
      assetId: asset.id,
      role: VideoReferenceRole.REFERENCE,
    })
    const added = set.references[0]!
    expect(added).toMatchObject({ name: '展厅实拍阀门', assetId: asset.id })
    const row = images.rows.get(added.id)!
    expect(row.storageKey).toBe(`assets/${WORKSPACE}/${sha256(PNG_BYTES)}.png`)
    expect((await service.loadForRender(generation)).references[0]).toEqual({
      key: row.storageKey,
      sha256: sha256(PNG_BYTES),
      extension: 'png',
    })
    expect((await assets.get(asset.id)).usageCount).toBe(1)

    const frame = await service.attachFromAsset(generation.id, {
      assetId: asset.id,
      role: VideoReferenceRole.FIRST_FRAME,
      name: '开场',
    })
    expect(frame.firstFrame).toMatchObject({ name: '开场', assetId: asset.id })
    expect(await service.loadNotes(generation.id)).toEqual(
      new Map([
        [added.id, { name: '展厅实拍阀门', origin: '来自素材库“展厅实拍阀门”，标注为实拍' }],
        [frame.firstFrame!.id, { name: '开场', origin: '来自素材库“展厅实拍阀门”，标注为实拍' }],
      ]),
    )
  })

  it('素材拓展生成的参考图在审核说明中附上需求名称、用途与提示词，需求已删除时只用名称', async () => {
    const added = await service.addGenerated(generation.id, {
      id: '00000000-0000-4000-8000-0000000000a1',
      name: '车间远景',
      bytes: PNG_BYTES,
    })
    const orphan = await service.addGenerated(generation.id, {
      id: '00000000-0000-4000-8000-0000000000a2',
      name: '包装特写',
      bytes: PNG_BYTES,
    })
    needs.seed({
      generationId: generation.id,
      imageId: added.id,
      name: '车间远景',
      purpose: '开场建立场景',
      prompt: '明亮的阀门装配车间远景',
    })
    const notes = await service.loadNotes(generation.id)
    expect(notes.get(added.id)).toMatchObject({
      name: '车间远景',
      generated: { name: '车间远景', purpose: '开场建立场景', prompt: '明亮的阀门装配车间远景' },
    })
    expect(notes.get(added.id)?.origin).toContain('不能作为实拍或事实依据')
    expect(notes.get(orphan.id)?.generated).toEqual({ name: '包装特写' })
  })

  it('从素材库添加沿用任务执行中、数量上限与素材归档的限制', async () => {
    const { asset } = await runInWorkspace(WORKSPACE, () => assets.upload(upload(), {}))
    const input = { assetId: asset.id, role: VideoReferenceRole.REFERENCE }
    for (let index = 0; index < VIDEO_MAX_REFERENCE_IMAGES; index++)
      await service.attachFromAsset(generation.id, input)
    await expect(service.attachFromAsset(generation.id, input)).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
    })
    const other = generations.seed({ status: VideoGenerationStatus.RENDERING, attempt: 1 })
    clipQueue.states.set(other.id + '-render-1', 'waiting')
    await expect(service.attachFromAsset(other.id, input)).rejects.toThrow('正在进行')
    clipQueue.states.clear()
    await assets.update(asset.id, { status: AssetStatus.ARCHIVED })
    await expect(service.attachFromAsset(other.id, input)).rejects.toThrow('已归档')
    expect((await assets.get(asset.id)).usageCount).toBe(VIDEO_MAX_REFERENCE_IMAGES)
  })

  it('存入素材库：读取参考图文件存为素材并记下对应素材，重复存入返回已有素材', async () => {
    const set = await service.upload(generation.id, VideoReferenceRole.REFERENCE, upload(), '侧面')
    const imageId = set.references[0]!.id
    const saved = await runInWorkspace(WORKSPACE, () =>
      service.saveToLibrary(generation.id, imageId, { tags: ['阀门'] }),
    )
    expect(saved.created).toBe(true)
    expect(saved.asset).toMatchObject({
      name: '侧面',
      tags: ['阀门'],
      source: AssetSource.REFERENCE_IMAGE,
      sourceGenerationId: generation.id,
      authenticity: AssetAuthenticity.UNKNOWN,
    })
    expect((await service.getSet(generation.id)).references[0]?.assetId).toBe(saved.asset.id)
    const again = await runInWorkspace(WORKSPACE, () =>
      service.saveToLibrary(generation.id, imageId, { name: '另一个名称' }),
    )
    expect(again).toMatchObject({ created: false, asset: { id: saved.asset.id, name: '侧面' } })
    await expect(
      service.saveToLibrary(generation.id, '00000000-0000-4000-8000-000000000000', {}),
    ).rejects.toMatchObject({ errorCode: ErrorCode.NOT_FOUND })
  })

  it('生成任务不存在时返回 NOT_FOUND', async () => {
    await expect(service.getSet('00000000-0000-4000-8000-000000000000')).rejects.toMatchObject({
      errorCode: ErrorCode.NOT_FOUND,
    })
    await expect(
      service.upload(
        '00000000-0000-4000-8000-000000000000',
        VideoReferenceRole.REFERENCE,
        upload(),
      ),
    ).rejects.toMatchObject({ errorCode: ErrorCode.NOT_FOUND })
  })
})
