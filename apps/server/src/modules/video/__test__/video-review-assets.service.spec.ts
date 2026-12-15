/**
 * @file 视频生成前素材核验测试
 * @description 验证真实图像按角色送审、参考图名称与素材来源标注、模拟模式的证据边界，图片缺失、快照变化、超限与外部响应异常时不会产生错误审核依据；以及逐图描述缓存（未变化不调用 Agent、只描述变化的图片、提示词版本变化后失效）、素材拓展 AI 图片只给文字说明不送 Agent、超时自动重试一次后失败。
 */
import { VIDEO_MAX_IMAGE_BYTES, VIDEO_MAX_REFERENCE_IMAGES } from '@knowframe/shared'
import { ReviewImageKind } from '@enums/video-review.enum'
import type { AnalyzeVideoInput } from '@integrations/agent/agent.port'
import { IntegrationError } from '@integrations/integration.error'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import { sha256 } from '@utils/hash.util'
import { encodeSolidPng } from '@utils/image.util'
import { InMemoryRepository } from '@utils/__test__/in-memory.fakes'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { VideoImageObservationEntity } from '../entities/video-image-observation.entity'
import { REVIEW_IMAGE_PROMPT_VERSION } from '../studio/review-image-evidence'
import { referenceLabel, VideoReviewAssetsService } from '../studio/video-review-assets.service'
import { fakeConfig } from './video-studio.fakes'

const generation = {
  id: '00000000-0000-4000-8000-0000000000ff',
  imageKey: 'private/product.png',
} as VideoGenerationEntity
const pictures = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(i => encodeSolidPng(10, 5, [i, i, i]))
function ref(name: string, index: number) {
  return { key: `private/${name}.png`, extension: 'png' as const, sha256: sha256(pictures[index]!) }
}
const sheet = ref('sheet', 1)
const assets = { firstFrame: ref('first', 2), references: [ref('extra', 3)] }

const TEXT_BY_LABEL: [string, string][] = [
  ['产品原图', '蓝色正面'],
  ['已确认三视图设定图', '背面缺标识'],
  ['首帧图', '仰拍'],
  ['参考图', '轮廓模糊'],
]

/** 按提示词中标注“需要描述”的素材逐项回答，与真实 Agent 的输出结构一致 */
function answer(input: AnalyzeVideoInput) {
  const targets = [...input.prompt.matchAll(/^素材 \d+：(.+)（需要描述）$/gm)].map(m => m[1]!)
  return {
    output: {
      observations: targets.map(
        label => TEXT_BY_LABEL.find(([prefix]) => label.startsWith(prefix))?.[1] ?? '未知',
      ),
      comparison: '需补铭牌特写',
    },
    engine: 'test',
    durationMs: 5,
  }
}

async function setup(mock = false, confirmedSheet: typeof sheet | null = sheet) {
  const storage = new MockStorageAdapter()
  const keys = [generation.imageKey!, sheet.key, assets.firstFrame.key, assets.references[0]!.key]
  for (const [i, key] of keys.entries()) {
    await storage.put({ key, body: pictures[i]!, contentType: 'image/png' })
  }
  const analyzeVideo = jest.fn(async (input: AnalyzeVideoInput) => answer(input))
  const observations = new InMemoryRepository<VideoImageObservationEntity>({}, [
    ['kind', 'sha256', 'promptVersion'],
  ])
  const service = new VideoReviewAssetsService(
    { confirmedSheet: jest.fn(async () => confirmedSheet) } as never,
    { analyzeVideo, engineOf: () => ({ id: mock ? 'mock' : 'test' }) } as never,
    storage,
    fakeConfig({ VIDEO_REVIEW_VISUAL_TIMEOUT_MS: 12345 }),
    observations as never,
  )
  return { service, storage, analyzeVideo, observations }
}

describe('VideoReviewAssetsService', () => {
  it('逐图提供证据，对应原图、设定图、首帧与补充参考图，不泄露存储位置', async () => {
    const { service, analyzeVideo } = await setup()
    const evidence = await service.describe(generation, assets, 'review-7')
    const input = analyzeVideo.mock.calls[0]![0]
    expect(input.idempotencyKey).toBe('review-7-visual')
    expect(input.timeoutMs).toBe(12345)
    expect(input.frames.map(frame => frame.bytes)).toEqual(pictures.slice(0, 4))
    expect(input.prompt).not.toContain('private/')
    expect(evidence).not.toContain('private/')
    expect(evidence).toContain('产品原图：蓝色正面')
    expect(evidence).toContain('已确认三视图设定图：背面缺标识')
    expect(evidence).toContain('首帧图：仰拍')
    expect(evidence).toContain('参考图 1：轮廓模糊')
    expect(evidence).toContain('需补铭牌特写')
  })

  it('参考图附上用户起的名称，未命名的保持编号', async () => {
    const { service, analyzeVideo } = await setup()
    const id = '00000000-0000-4000-8000-000000000001'
    const named = { ...assets, referenceIds: [id] }
    const evidence = await service.describe(
      generation,
      named,
      'id',
      new Map([[id, { name: '阀门正面' }]]),
    )
    expect(analyzeVideo.mock.calls[0]![0].prompt).toContain(
      '素材 4：参考图 1（用户命名“阀门正面”）',
    )
    expect(evidence).toContain('参考图 1（用户命名“阀门正面”）：轮廓模糊')
    expect(await service.describe(generation, named, 'id', new Map())).toContain(
      '参考图 1：轮廓模糊',
    )
  })

  it('从素材库添加的参考图附上素材来源与真实性标注', async () => {
    const { service, analyzeVideo } = await setup()
    const id = '00000000-0000-4000-8000-000000000001'
    const notes = new Map([[id, { name: '阀门正面', origin: '来自素材库“展厅实拍”，标注为实拍' }]])
    await service.describe(generation, { ...assets, referenceIds: [id] }, 'id', notes)
    expect(analyzeVideo.mock.calls[0]![0].prompt).toContain(
      '参考图 1（用户命名“阀门正面”；来自素材库“展厅实拍”，标注为实拍）',
    )
    expect(referenceLabel(1, { origin: '来自素材库“三视图”，标注为 AI 生成' })).toBe(
      '参考图 2（来自素材库“三视图”，标注为 AI 生成）',
    )
  })

  it('首帧图携带素材库真实性标注，且用户命名的特殊字符不会误触发路径泄露拦截', async () => {
    const { service, analyzeVideo } = await setup()
    const frameId = '00000000-0000-4000-8000-000000000009'
    const refId = '00000000-0000-4000-8000-000000000001'
    const notes = new Map([
      [
        frameId,
        { name: '概念首帧', origin: '来自素材库“AI 车间概念”，标注为 AI 生成，说明：仅示意' },
      ],
      [refId, { name: 'https://client-note/C:\\demo' }],
    ])
    const evidence = await service.describe(
      generation,
      { ...assets, firstFrameId: frameId, referenceIds: [refId] },
      'id',
      notes,
    )
    expect(analyzeVideo.mock.calls[0]![0].prompt).toContain(
      '首帧图（用户命名“概念首帧”；来自素材库“AI 车间概念”，标注为 AI 生成，说明：仅示意）',
    )
    expect(evidence).toContain('首帧图（用户命名“概念首帧”')
    expect(evidence).toContain('参考图 1（用户命名“https://client-note/C:\\demo”）：轮廓模糊')
  })

  it('缺少可选图片时只列出设定图，模拟模式不捏造画面证据', async () => {
    const { service, analyzeVideo } = await setup(true)
    const evidence = await service.describe(
      { ...generation, imageKey: null },
      { references: [] },
      'id',
    )
    expect(evidence).toContain('模拟模式')
    expect(evidence).toContain('未分析画面内容')
    expect(evidence).toContain('已确认三视图设定图')
    expect(evidence).not.toMatch(/产品原图|首帧图|参考图 1/)
    expect(analyzeVideo).not.toHaveBeenCalled()
  })

  it('找不到素材或读取前发现超限时不下载图片', async () => {
    const { service, storage } = await setup()
    const get = jest.spyOn(storage, 'get')
    jest
      .spyOn(storage, 'stat')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ size: VIDEO_MAX_IMAGE_BYTES + 1 })
    await expect(service.describe(generation, assets, 'id')).rejects.toThrow('产品原图缺失')
    await expect(service.describe(generation, assets, 'id')).rejects.toThrow('过大')
    await expect(
      service.describe(
        generation,
        { references: Array.from({ length: VIDEO_MAX_REFERENCE_IMAGES + 1 }, () => sheet) },
        'id',
      ),
    ).rejects.toThrow('数量上限')
    expect(get).not.toHaveBeenCalled()
  })

  it('存储内容与确认时哈希不一致，不能使用新图片替代旧快照审核', async () => {
    const { service, storage, analyzeVideo } = await setup()
    await storage.put({ key: sheet.key, body: pictures[0]!, contentType: 'image/png' })
    await expect(service.describe(generation, assets, 'id')).rejects.toThrow('三视图设定图已变化')
    expect(analyzeVideo).not.toHaveBeenCalled()
  })

  it('未逐图返回或返回敏感位置时不产生证据，也不写入缓存', async () => {
    const { service, analyzeVideo, observations } = await setup()
    analyzeVideo
      .mockResolvedValueOnce({
        output: { observations: ['仅一张'], comparison: '未知' },
        engine: 'test',
        durationMs: 0,
      })
      .mockResolvedValueOnce({
        output: {
          observations: ['1', '2', '3', '4'],
          comparison: 'https://x.test/?Signature=test',
        },
        engine: 'test',
        durationMs: 0,
      })
    await expect(service.describe(generation, assets, 'id')).rejects.toThrow('分析结果不完整')
    await expect(service.describe(generation, assets, 'id')).rejects.toThrow('无关路径')
    expect(observations.all()).toHaveLength(0)
  })

  it('图片均未变化时重新审核不调用 Agent，证据与首次一致', async () => {
    const { service, analyzeVideo, observations } = await setup()
    const first = await service.describe(generation, assets, 'review-1')
    expect(analyzeVideo).toHaveBeenCalledTimes(1)
    expect(observations.all()).toHaveLength(5)
    const again = await service.describe(generation, assets, 'review-2')
    expect(analyzeVideo).toHaveBeenCalledTimes(1)
    expect(again).toBe(first)
  })

  it('只换了一张参考图时只描述这张，并附上原图与设定图对照', async () => {
    const { service, storage, analyzeVideo } = await setup()
    await service.describe(generation, assets, 'review-1')
    await storage.put({ key: 'private/new.png', body: pictures[4]!, contentType: 'image/png' })
    const changed = { ...assets, references: [ref('new', 4)] }
    const evidence = await service.describe(generation, changed, 'review-2')
    expect(analyzeVideo).toHaveBeenCalledTimes(2)
    const input = analyzeVideo.mock.calls[1]![0]
    expect(input.frames.map(frame => frame.bytes)).toEqual([pictures[4], pictures[0], pictures[1]])
    expect(input.prompt).toContain('素材 1：参考图 1（需要描述）')
    expect(input.prompt).toContain('素材 2：产品原图（仅供对照，不需要描述）')
    expect(input.prompt).toContain('- 首帧图：仰拍')
    expect(input.prompt).not.toMatch(/首帧图（需要描述）/)
    expect(evidence).toContain('首帧图：仰拍')
    expect(evidence).toContain('参考图 1：轮廓模糊')
  })

  it('参考图超过单批上限时分批描述，每批都附上原图与设定图', async () => {
    const { service, storage, analyzeVideo } = await setup()
    const refs = []
    for (let i = 3; i < 11; i++) {
      const image = ref(`r${i}`, i)
      await storage.put({ key: image.key, body: pictures[i]!, contentType: 'image/png' })
      refs.push(image)
    }
    await service.describe(generation, { references: refs }, 'big')
    expect(analyzeVideo.mock.calls.map(call => call[0].idempotencyKey)).toEqual([
      'big-visual',
      'big-visual-1',
    ])
    const second = analyzeVideo.mock.calls[1]![0]
    expect(second.frames.map(frame => frame.bytes).slice(-2)).toEqual([pictures[0], pictures[1]])
    expect(second.frames).toHaveLength(4)
  })

  it('提示词版本变化后旧描述不再使用', async () => {
    const { service, analyzeVideo, observations } = await setup()
    for (const [kind, index] of [
      [ReviewImageKind.PRODUCT, 0],
      [ReviewImageKind.SHEET, 1],
      [ReviewImageKind.FIRST_FRAME, 2],
      [ReviewImageKind.REFERENCE, 3],
    ] as const) {
      observations.seed({
        kind,
        sha256: sha256(pictures[index]!),
        promptVersion: REVIEW_IMAGE_PROMPT_VERSION - 1,
        observation: '旧描述',
        engine: 'old',
      })
    }
    const evidence = await service.describe(generation, assets, 'id')
    expect(analyzeVideo).toHaveBeenCalledTimes(1)
    expect(evidence).not.toContain('旧描述')
  })

  it('素材拓展 AI 生成的参考图不送 Agent，改用需求说明', async () => {
    const { service, analyzeVideo } = await setup()
    const id = '00000000-0000-4000-8000-0000000000a1'
    const notes = new Map([
      [
        id,
        {
          name: '车间远景',
          origin: '由素材拓展 AI 生成',
          generated: { name: '车间远景', purpose: '开场建立场景', prompt: '车间'.repeat(200) },
        },
      ],
    ])
    const evidence = await service.describe(
      generation,
      { ...assets, referenceIds: [id] },
      'id',
      notes,
    )
    const input = analyzeVideo.mock.calls[0]![0]
    expect(input.frames.map(frame => frame.bytes)).toEqual(pictures.slice(0, 3))
    expect(input.prompt).not.toContain('参考图 1')
    expect(evidence).toContain(
      '参考图 1（用户命名“车间远景”；由素材拓展 AI 生成）：素材拓展需求“车间远景”生成',
    )
    expect(evidence).toContain('用途：开场建立场景')
    expect(evidence).toContain('AI 生成，仅作构图/场景参考，不能作为实拍或事实依据')
    expect(evidence).toMatch(/生图提示词：(车间){100}…/)
  })

  it('只有 AI 生成的参考图时完全不调用 Agent', async () => {
    const { service, analyzeVideo } = await setup(false, null)
    const id = '00000000-0000-4000-8000-0000000000a1'
    const evidence = await service.describe(
      { ...generation, imageKey: null },
      { references: [assets.references[0]!], referenceIds: [id] },
      'id',
      new Map([[id, { generated: { name: '包装特写' } }]]),
    )
    expect(analyzeVideo).not.toHaveBeenCalled()
    expect(evidence).toContain('素材拓展需求“包装特写”生成')
    expect(evidence).not.toContain('生图提示词')
  })

  it('超时自动重试一次，成功后正常给出证据', async () => {
    const { service, analyzeVideo } = await setup()
    analyzeVideo.mockRejectedValueOnce(new IntegrationError('agent', 'timeout', true))
    const evidence = await service.describe(generation, assets, 'id')
    expect(analyzeVideo.mock.calls.map(call => call[0].idempotencyKey)).toEqual([
      'id-visual',
      'id-visual-retry1',
    ])
    expect(evidence).toContain('产品原图：蓝色正面')
  })

  it('重试后仍超时则审核失败，异常不暴露请求参数；不可重试的错误不重试', async () => {
    const { service, analyzeVideo } = await setup()
    const timeout = new IntegrationError('agent', 'timeout: https://x.test/?Signature=test', true)
    analyzeVideo.mockRejectedValueOnce(timeout).mockRejectedValueOnce(timeout)
    await expect(service.describe(generation, assets, 'id')).rejects.toMatchObject({
      message: '素材画面分析失败，请稍后重新审核',
      retryable: true,
    })
    expect(analyzeVideo).toHaveBeenCalledTimes(2)
    analyzeVideo.mockRejectedValueOnce(new IntegrationError('agent', 'bad request', false))
    await expect(service.describe(generation, assets, 'id')).rejects.toMatchObject({
      message: '素材画面分析失败，请稍后重新审核',
      retryable: false,
    })
    expect(analyzeVideo).toHaveBeenCalledTimes(3)
  })
})
