/**
 * @file 素材库服务测试
 * @description 验证素材上传校验、工作空间上下文要求、同内容 SHA-256 去重与归档自动恢复、按类型与关键词、标签筛选、参考图取用限制、取用计数与审核真实性说明，以及背景音乐上传（格式识别、时长探测与探测失败降级、无音轨拒收）、授权说明修改与取用为配乐的校验。
 */
import { Logger } from '@nestjs/common'
import {
  ASSET_MAX_AUDIO_UPLOAD_BYTES,
  ASSET_MAX_UPLOAD_BYTES,
  AssetAuthenticity,
  AssetKind,
  AssetSource,
  AssetStatus,
  ErrorCode,
  VIDEO_MAX_IMAGE_BYTES,
} from '@knowframe/shared'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { IntegrationError } from '@integrations/integration.error'
import { MockMediaProbeAdapter } from '@integrations/media-probe/adapters/mock.adapter'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import { encodeSolidPng } from '@utils/image.util'
import { InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import { AssetLibraryService } from '../asset-library.service'
import type { AssetEntity } from '../entities/asset.entity'

const WORKSPACE = '12745def-2687-4ee1-aa45-7364e4fbed53'
const PNG_A = encodeSolidPng(12, 8, [10, 20, 30])
const PNG_B = encodeSolidPng(16, 16, [80, 90, 100])

function wav(seconds: number, rate = 8000): Buffer {
  const data = Math.round(seconds * rate) * 2
  const header = Buffer.alloc(44)
  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(36 + data, 4)
  header.write('WAVE', 8, 'ascii')
  header.write('fmt ', 12, 'ascii')
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36, 'ascii')
  header.writeUInt32LE(data, 40)
  return Buffer.concat([header, Buffer.alloc(data)])
}

const inWs = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(WORKSPACE, fn)

describe('AssetLibraryService', () => {
  let repository: InMemoryRepository<AssetEntity>
  let storage: MockStorageAdapter
  let service: AssetLibraryService
  let probe: MockMediaProbeAdapter

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    repository = new InMemoryRepository<AssetEntity>()
    storage = new MockStorageAdapter()
    probe = new MockMediaProbeAdapter()
    service = new AssetLibraryService(
      repository as never,
      storage,
      probe,
      new InMemoryRepository() as never,
      new InMemoryRepository() as never,
    )
  })

  afterEach(() => jest.restoreAllMocks())

  it('校验空文件、超限、非图片格式与缺少工作空间上下文', async () => {
    await expect(inWs(() => service.upload(undefined, {}))).rejects.toMatchObject({
      errorCode: ErrorCode.VALIDATION_FAILED,
    })
    await expect(
      inWs(() =>
        service.upload(
          { buffer: Buffer.alloc(ASSET_MAX_UPLOAD_BYTES + 1), size: ASSET_MAX_UPLOAD_BYTES + 1 },
          {},
        ),
      ),
    ).rejects.toMatchObject({ errorCode: ErrorCode.VALIDATION_FAILED })
    await expect(
      inWs(() => service.upload({ buffer: Buffer.from('invalid'), size: 7 }, {})),
    ).rejects.toMatchObject({ errorCode: ErrorCode.VALIDATION_FAILED })
    await expect(service.upload({ buffer: PNG_A, size: PNG_A.length }, {})).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
    })
  })

  it('按内容 SHA-256 去重，已归档素材再次存入时自动恢复为可用', async () => {
    const first = await inWs(() =>
      service.upload(
        { buffer: PNG_A, size: PNG_A.length },
        {
          name: '球阀实拍',
          description: '不锈钢 DN50',
          tags: ['阀门', '实拍'],
          authenticity: AssetAuthenticity.REAL_PHOTO,
        },
      ),
    )
    expect(first.created).toBe(true)
    expect(first.asset).toMatchObject({
      name: '球阀实拍',
      width: 12,
      height: 8,
      status: AssetStatus.ACTIVE,
      authenticity: AssetAuthenticity.REAL_PHOTO,
    })

    const dup = await inWs(() =>
      service.upload({ buffer: PNG_A, size: PNG_A.length }, { name: '重复命名' }),
    )
    expect(dup).toMatchObject({ created: false, asset: { id: first.asset.id, name: '球阀实拍' } })

    const archived = await inWs(() =>
      service.update(first.asset.id, { status: AssetStatus.ARCHIVED }),
    )
    expect(archived.status).toBe(AssetStatus.ARCHIVED)
    await expect(inWs(() => service.pickImage(first.asset.id))).rejects.toThrow('已归档')

    const restored = await inWs(() =>
      service.collect({
        bytes: PNG_A,
        source: AssetSource.REFERENCE_IMAGE,
        sourceGenerationId: '00000000-0000-4000-8000-000000000010',
        sourceRef: '00000000-0000-4000-8000-000000000011',
        defaultName: '参考图',
        authenticity: AssetAuthenticity.UNKNOWN,
      }),
    )
    expect(restored).toMatchObject({
      created: false,
      asset: { id: first.asset.id, status: AssetStatus.ACTIVE },
    })
  })

  it('支持取用校验、计数更新、媒体读取、审核说明与分页筛选', async () => {
    const { asset: a } = await inWs(() =>
      service.upload(
        { buffer: PNG_A, size: PNG_A.length },
        {
          name: '车间全景',
          description: '数控车床产线',
          tags: ['车间'],
          authenticity: AssetAuthenticity.REAL_PHOTO,
        },
      ),
    )
    const { asset: b } = await inWs(() =>
      service.collect({
        bytes: PNG_B,
        source: AssetSource.PRODUCT_VIEW,
        sourceGenerationId: '00000000-0000-4000-8000-000000000020',
        sourceRef: '00000000-0000-4000-8000-000000000021',
        defaultName: '三视图第 1 版',
        tags: ['设定图'],
        authenticity: AssetAuthenticity.AI_GENERATED,
      }),
    )

    const picked = await inWs(() => service.pickImage(a.id))
    expect(picked.name).toBe('车间全景')
    await inWs(() => service.recordUse(a.id))
    expect((await inWs(() => service.get(a.id))).usageCount).toBe(1)

    const media = await inWs(() => service.getMedia(a.id))
    expect(media).toMatchObject({ contentType: 'image/png', size: PNG_A.length })

    const notes = await inWs(() => service.reviewNotes([a.id, b.id, a.id]))
    expect(notes.get(a.id)).toEqual({
      name: '车间全景',
      authenticity: AssetAuthenticity.REAL_PHOTO,
      description: '数控车床产线',
    })
    expect(notes.get(b.id)?.authenticity).toBe(AssetAuthenticity.AI_GENERATED)

    // 超过参考图大小上限的三视图素材不能被选作普通参考图
    repository.rows.get(b.id)!.bytes = VIDEO_MAX_IMAGE_BYTES + 1
    await expect(inWs(() => service.pickImage(b.id))).rejects.toMatchObject({
      errorCode: ErrorCode.VALIDATION_FAILED,
    })

    const page = await inWs(() =>
      service.list({
        page: 1,
        pageSize: 20,
        status: AssetStatus.ACTIVE,
        kind: AssetKind.IMAGE,
        authenticity: AssetAuthenticity.REAL_PHOTO,
      }),
    )
    expect(page.items.map(item => item.id)).toEqual([a.id])
  })

  it('上传背景音乐：识别格式、记录时长与授权说明，按类型列出并取用为配乐', async () => {
    const { asset: image } = await inWs(() =>
      service.upload({ buffer: PNG_A, size: PNG_A.length }, { name: '图片' }),
    )
    const song = wav(2.5)
    const { asset, created } = await inWs(() =>
      service.uploadAudio(
        { buffer: song, size: song.length },
        { name: '轻快钢琴', tags: ['轻快'], licenseNote: '自有版权' },
      ),
    )
    expect(created).toBe(true)
    expect(asset).toMatchObject({
      kind: AssetKind.AUDIO,
      contentType: 'audio/wav',
      durationSec: 2.5,
      licenseNote: '自有版权',
      width: null,
      authenticity: AssetAuthenticity.UNKNOWN,
    })

    const audios = await inWs(() =>
      service.list({ page: 1, pageSize: 20, status: AssetStatus.ACTIVE, kind: AssetKind.AUDIO }),
    )
    expect(audios.items.map(item => item.id)).toEqual([asset.id])
    const images = await inWs(() =>
      service.list({ page: 1, pageSize: 20, status: AssetStatus.ACTIVE, kind: AssetKind.IMAGE }),
    )
    expect(images.items.map(item => item.id)).toEqual([image.id])

    await expect(inWs(() => service.pickAudio(asset.id))).resolves.toMatchObject({
      extension: 'wav',
      durationSec: 2.5,
      licenseNote: '自有版权',
    })
    await expect(inWs(() => service.pickAudio(image.id))).rejects.toMatchObject({
      errorCode: ErrorCode.VALIDATION_FAILED,
    })
    await expect(inWs(() => service.pickImage(asset.id))).rejects.toMatchObject({
      errorCode: ErrorCode.VALIDATION_FAILED,
    })

    const updated = await inWs(() => service.update(asset.id, { licenseNote: '曲库授权 #1' }))
    expect(updated.licenseNote).toBe('曲库授权 #1')
    await expect(
      inWs(() => service.update(image.id, { licenseNote: '不适用' })),
    ).rejects.toMatchObject({ errorCode: ErrorCode.VALIDATION_FAILED })

    await inWs(() => service.update(asset.id, { status: AssetStatus.ARCHIVED }))
    await expect(inWs(() => service.pickAudio(asset.id))).rejects.toThrow('已归档')
  })

  it('背景音乐校验格式、大小与音轨，探测失败时按时长未知存入', async () => {
    const upload = (bytes: Buffer) =>
      inWs(() =>
        service.uploadAudio({ buffer: bytes, size: bytes.length }, { licenseNote: '自有版权' }),
      )
    await expect(
      inWs(() => service.uploadAudio(undefined, { licenseNote: '自有版权' })),
    ).rejects.toMatchObject({ errorCode: ErrorCode.VALIDATION_FAILED })
    await expect(upload(PNG_A)).rejects.toThrow('音频只支持')
    const huge = Buffer.concat([wav(0.1), Buffer.alloc(ASSET_MAX_AUDIO_UPLOAD_BYTES)])
    await expect(upload(huge)).rejects.toThrow('音频不能超过 30 MB')

    jest.spyOn(probe, 'probeAudio').mockResolvedValueOnce({ durationSec: 3, hasAudio: false })
    await expect(upload(wav(3))).rejects.toThrow('没有音轨')

    jest
      .spyOn(probe, 'probeAudio')
      .mockRejectedValueOnce(new IntegrationError('media-probe', '未找到 ffprobe', false))
    const mp3 = Buffer.concat([Buffer.from('ID3\u0004', 'latin1'), Buffer.alloc(64, 1)])
    const saved = await upload(mp3)
    expect(saved.asset).toMatchObject({ contentType: 'audio/mpeg', durationSec: null })
  })
})
