/**
 * @file 视频角色卡服务测试
 * @description 验证写脚本时按选用顺序读取角色设定；脚本回写后把角色主图加入参考图（同素材同名复用、达到参考图上限跳过）并按名称绑定分镜资源（草稿版本号随之加一），只在任务仍处于本次脚本结果时回写；没有主图或绑定出错时不影响脚本。
 */
import { Logger } from '@nestjs/common'
import {
  VIDEO_MAX_REFERENCE_IMAGES,
  VideoGenerationStatus,
  VideoReferenceOrigin,
  VideoReferenceRole,
  VideoResourceKind,
} from '@knowframe/shared'
import type { CharacterBrief } from '@modules/asset/asset-library.service'
import { InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { VideoReferenceImageEntity } from '../entities/video-reference-image.entity'
import { VideoCharacterService } from '../references/video-character.service'
import { createDraftHistory } from './video-studio.fakes'

const LIN_ID = '11111111-1111-4111-8111-111111111111'
const WANG_ID = '22222222-2222-4222-8222-222222222222'
const ASSET_ID = '33333333-3333-4333-8333-333333333333'

const brief = (name: string, image: CharacterBrief['image']): CharacterBrief => ({
  id: name === '小林' ? LIN_ID : WANG_ID,
  name,
  appearance: '',
  wardrobe: '',
  personality: '',
  speakingTone: '',
  image,
})

const LIN = brief('小林', {
  id: ASSET_ID,
  name: '小林 设定图',
  storageKey: 'assets/ws/lin.png',
  contentType: 'image/png',
  sha256: 'a'.repeat(64),
})

describe('VideoCharacterService', () => {
  let generations: InMemoryRepository<VideoGenerationEntity>
  let images: InMemoryRepository<VideoReferenceImageEntity>
  let assets: { characterBriefs: jest.Mock; recordUse: jest.Mock }
  let service: VideoCharacterService

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    generations = new InMemoryRepository<VideoGenerationEntity>()
    images = new InMemoryRepository<VideoReferenceImageEntity>()
    assets = { characterBriefs: jest.fn(async () => [LIN]), recordUse: jest.fn() }
    service = new VideoCharacterService(
      generations as never,
      images as never,
      assets as never,
      createDraftHistory(generations),
    )
  })

  afterEach(() => jest.restoreAllMocks())

  const seedGeneration = (visuals: string[]): VideoGenerationEntity =>
    generations.seed({
      status: VideoGenerationStatus.SCRIPTED,
      attempt: 1,
      characters: [{ id: LIN_ID, name: '小林' }],
      shots: visuals.map(visual => ({ startSec: 0, endSec: 5, visual, caption: '' })),
    })

  it('按选用顺序读取角色设定，未选用时不读取', async () => {
    const generation = seedGeneration([])
    await expect(service.loadBriefs(generation)).resolves.toEqual([LIN])
    expect(assets.characterBriefs).toHaveBeenCalledWith([LIN_ID])
    assets.characterBriefs.mockClear()
    await expect(service.loadBriefs({ ...generation, characters: null })).resolves.toEqual([])
    expect(assets.characterBriefs).not.toHaveBeenCalled()
  })

  it('把角色主图加入参考图并绑定分镜，重新写脚本时复用同一张参考图', async () => {
    const generation = seedGeneration(['小林走进车间', '产品特写'])
    await service.bindQuietly(generation.id, 1, [LIN, brief('王工', null)])
    const [reference] = images.all()
    expect(images.all()).toHaveLength(1)
    expect(reference).toMatchObject({
      generationId: generation.id,
      role: VideoReferenceRole.REFERENCE,
      origin: VideoReferenceOrigin.ASSET,
      name: '小林',
      assetId: ASSET_ID,
      storageKey: 'assets/ws/lin.png',
    })
    expect(assets.recordUse).toHaveBeenCalledWith(ASSET_ID)
    expect(generations.rows.get(generation.id)?.shots[0]?.resources).toEqual([
      { kind: VideoResourceKind.PERSON, name: '小林', imageId: reference!.id },
    ])
    expect(generations.rows.get(generation.id)?.shots[1]?.resources).toBeUndefined()
    // 自动绑定改了分镜，草稿版本号加一，正在编辑的页面再提交会收到冲突提示
    expect(generations.rows.get(generation.id)?.draftRevision).toBe(1)

    generations.rows.get(generation.id)!.shots = [
      { startSec: 0, endSec: 5, visual: '小林讲解', caption: '' },
    ]
    await service.bindQuietly(generation.id, 1, [LIN])
    expect(images.all()).toHaveLength(1)
    expect(generations.rows.get(generation.id)?.shots[0]?.resources?.[0]?.imageId).toBe(
      reference!.id,
    )
  })

  it('任务已进入新的尝试或离开脚本完成状态时不回写分镜', async () => {
    const generation = seedGeneration(['小林走进车间'])
    generations.rows.get(generation.id)!.attempt = 2
    await service.bindQuietly(generation.id, 1, [LIN])
    expect(generations.rows.get(generation.id)?.shots[0]?.resources).toBeUndefined()
  })

  it('参考图已满时跳过角色主图，绑定出错只记录日志', async () => {
    const generation = seedGeneration(['小林走进车间'])
    for (let i = 0; i < VIDEO_MAX_REFERENCE_IMAGES; i++)
      images.seed({ generationId: generation.id, role: VideoReferenceRole.REFERENCE, name: null })
    await service.bindQuietly(generation.id, 1, [LIN])
    expect(images.all()).toHaveLength(VIDEO_MAX_REFERENCE_IMAGES)
    expect(generations.rows.get(generation.id)?.shots[0]?.resources).toBeUndefined()

    jest.spyOn(images, 'find').mockRejectedValueOnce(new Error('db down'))
    await expect(service.bindQuietly(generation.id, 1, [LIN])).resolves.toBeUndefined()
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      expect.objectContaining({ msg: '角色参考图自动绑定失败，可在分镜中手动关联' }),
    )
  })
})
