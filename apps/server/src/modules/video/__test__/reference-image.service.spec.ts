/**
 * @file 视频参考图服务测试
 * @description 用内存仓储与 mock 存储验证首帧图与参考图的上传校验（大小、格式、数量上限）、首帧图只保留最新一张、删除只删记录不删存储图片，以及渲染读取的存储位置与哈希；不连接数据库与外部存储。
 */
import { ErrorCode, VIDEO_MAX_IMAGE_BYTES, VideoReferenceRole } from '@knowframe/shared'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import { sha256 } from '@utils/hash.util'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { VideoReferenceImageEntity } from '../entities/video-reference-image.entity'
import { ReferenceImageService } from '../references/reference-image.service'
import { InMemoryRepository, PNG_BYTES } from './video-studio.fakes'

const upload = (size = PNG_BYTES.length): { buffer: Buffer; size: number } => ({
  buffer: PNG_BYTES,
  size,
})

describe('ReferenceImageService', () => {
  let generations: InMemoryRepository<VideoGenerationEntity>
  let images: InMemoryRepository<VideoReferenceImageEntity>
  let storage: MockStorageAdapter
  let service: ReferenceImageService
  let generation: VideoGenerationEntity

  beforeEach(() => {
    generations = new InMemoryRepository<VideoGenerationEntity>()
    images = new InMemoryRepository<VideoReferenceImageEntity>()
    storage = new MockStorageAdapter()
    service = new ReferenceImageService(generations as never, images as never, storage)
    generation = generations.seed({})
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

  it('参考图最多 6 张，第 7 张返回 INVALID_STATE 且不入库', async () => {
    for (let index = 0; index < 6; index++) {
      await service.upload(generation.id, VideoReferenceRole.REFERENCE, upload())
    }
    await expect(
      service.upload(generation.id, VideoReferenceRole.REFERENCE, upload()),
    ).rejects.toMatchObject({ errorCode: ErrorCode.INVALID_STATE })
    expect(images.rows.size).toBe(6)
  })

  it('首帧图只保留最新一张，再次上传替换记录但保留存储中的图片', async () => {
    const first = await service.upload(generation.id, VideoReferenceRole.FIRST_FRAME, upload())
    const replaced = await service.upload(generation.id, VideoReferenceRole.FIRST_FRAME, upload())

    expect(replaced.firstFrame).not.toBeNull()
    expect(replaced.firstFrame?.id).not.toBe(first.firstFrame?.id)
    expect(await service.hasFirstFrame(generation.id)).toBe(true)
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
    await service.upload(generation.id, VideoReferenceRole.REFERENCE, upload())
    await service.upload(generation.id, VideoReferenceRole.FIRST_FRAME, upload())

    const withFrame = await service.loadForRender(generation)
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
