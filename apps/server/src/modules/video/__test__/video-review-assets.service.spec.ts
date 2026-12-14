/**
 * @file 视频生成前素材核验测试
 * @description 验证真实图像按角色送审、参考图名称与素材来源标注、模拟模式的证据边界，以及图片缺失、快照变化、超限与外部响应异常时不会产生错误审核依据。
 */
import { VIDEO_MAX_IMAGE_BYTES, VIDEO_MAX_REFERENCE_IMAGES } from '@knowframe/shared'
import type { AnalyzeVideoInput } from '@integrations/agent/agent.port'
import { IntegrationError } from '@integrations/integration.error'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import { sha256 } from '@utils/hash.util'
import { encodeSolidPng } from '@utils/image.util'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import { referenceLabel, VideoReviewAssetsService } from '../studio/video-review-assets.service'
import { fakeConfig } from './video-studio.fakes'

const generation = { imageKey: 'private/product.png' } as VideoGenerationEntity
const pictures = [1, 2, 3, 4].map(i => encodeSolidPng(10, 5, [i, i, i]))
function ref(name: string, index: number) {
  return { key: `private/${name}.png`, extension: 'png' as const, sha256: sha256(pictures[index]!) }
}
const sheet = ref('sheet', 1)
const assets = { firstFrame: ref('first', 2), references: [ref('extra', 3)] }

async function setup(mock = false) {
  const storage = new MockStorageAdapter()
  const keys = [generation.imageKey!, sheet.key, assets.firstFrame.key, assets.references[0]!.key]
  for (const [i, key] of keys.entries()) {
    await storage.put({ key, body: pictures[i]!, contentType: 'image/png' })
  }
  const analyzeVideo = jest.fn(async (_input: AnalyzeVideoInput) => ({
    output: {
      observations: ['蓝色正面', '背面缺标识', '仰拍', '轮廓模糊'],
      comparison: '需补铭牌特写',
    },
    engine: 'test',
    durationMs: 5,
  }))
  const service = new VideoReviewAssetsService(
    { confirmedSheet: jest.fn(async () => sheet) } as never,
    { analyzeVideo, engineOf: () => ({ id: mock ? 'mock' : 'test' }) } as never,
    storage,
    fakeConfig({ VIDEO_ANALYSIS_TIMEOUT_MS: 12345 }),
  )
  return { service, storage, analyzeVideo }
}

describe('VideoReviewAssetsService', () => {
  it('逐图提供证据，对应原图、设定图、首帧与补充参考图，不泄露存储位置', async () => {
    const { service, analyzeVideo } = await setup()
    const evidence = await service.describe(generation, assets, 'review-7')
    const input = analyzeVideo.mock.calls[0]![0]
    expect(input.idempotencyKey).toBe('review-7-visual')
    expect(input.timeoutMs).toBe(12345)
    expect(input.frames.map(frame => frame.bytes)).toEqual(pictures)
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
    expect(await service.describe(generation, named, 'id', new Map())).toContain('参考图 1：')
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
      [frameId, { name: '概念首帧', origin: '来自素材库“AI 车间概念”，标注为 AI 生成，说明：仅示意' }],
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

  it('未逐图返回、返回敏感位置或调用超时均不产生证据，异常不暴露请求参数', async () => {
    const { service, analyzeVideo } = await setup()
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
      .mockRejectedValueOnce(
        new IntegrationError('agent', 'timeout: https://x.test/?Signature=test', true),
      )
    await expect(service.describe(generation, assets, 'id')).rejects.toThrow('分析结果不完整')
    await expect(service.describe(generation, assets, 'id')).rejects.toThrow('无关路径')
    await expect(service.describe(generation, assets, 'id')).rejects.toMatchObject({
      message: '素材画面分析失败，请稍后重新审核',
      retryable: true,
    })
  })
})
