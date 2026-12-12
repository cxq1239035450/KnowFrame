/**
 * @file 镜头素材恢复测试
 * @description 验证画质与模型快照、提交去重、未知提交核对、明确失败重做、下载重试耗尽与跨渲染复用，以及参考图与首帧进入快照、随提交传递与素材错误后退回 pending、整段生成只产一段素材，以及原生声音开关（静音快照哈希不变、有声生成新素材并在列表与合成输入中标记）与字幕烧录开关（开启时哈希不变，关闭时生成要求无文字的新素材）；不调用外部服务。
 */
import {
  VideoClipGuideMode,
  VideoClipSplitMode,
  VideoClipStatus,
  VideoGenerationStatus,
  WHOLE_VIDEO_SHOT_INDEX,
} from '@knowframe/shared'
import { IntegrationError } from '@integrations/integration.error'
import { VideoGenAssetError } from '@integrations/video-gen/video-gen.error'
import { sha256 } from '@utils/hash.util'
import { MockVideoGenAdapter } from '@integrations/video-gen/adapters/mock.adapter'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import { ClipImageFitter } from '../clips/clip-image-fitter'
import { VideoClipJobService } from '../clips/video-clip-job.service'
import { VideoClipService } from '../clips/video-clip.service'
import { type ClipImageRef, type ClipPlanAssets, planClipInputs } from '../clips/clip-plan'
import type { VideoClipEntity } from '../entities/video-clip.entity'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import { fakeConfig, InMemoryRepository } from './video-studio.fakes'

const refOf = (name: string): ClipImageRef => ({
  key: `video-studio/generations/g/${name}.png`,
  sha256: sha256(Buffer.from(name)),
  extension: 'png',
})

describe('镜头生成与恢复', () => {
  let clips: InMemoryRepository<VideoClipEntity>
  let generations: InMemoryRepository<VideoGenerationEntity>
  let adapter: MockVideoGenAdapter
  let storage: MockStorageAdapter
  let service: VideoClipService
  let jobs: VideoClipJobService
  let generation: VideoGenerationEntity
  let assets: ClipPlanAssets
  let firstFrameAssets: ClipPlanAssets

  beforeEach(async () => {
    clips = new InMemoryRepository<VideoClipEntity>()
    generations = new InMemoryRepository<VideoGenerationEntity>()
    adapter = new MockVideoGenAdapter()
    storage = new MockStorageAdapter()
    service = new VideoClipService(clips as never, adapter, storage)
    jobs = new VideoClipJobService(
      clips as never,
      generations as never,
      adapter,
      storage,
      service,
      fakeConfig({ COMFYUI_GENERATION_TIMEOUT_MS: 1000, COMFYUI_POLL_INTERVAL_MS: 1 }),
      new ClipImageFitter(storage, { pad: jest.fn() } as never),
    )
    generation = generations.seed({
      status: VideoGenerationStatus.RENDERING,
      attempt: 1,
      clipAudio: false,
      regenerateClipIds: [],
      videoPrompt: '写实产品镜头',
      negativePrompt: '',
      aspectRatio: '9:16',
      shots: [{ startSec: 0, endSec: 3, visual: '水杯近景', caption: '旧字幕' }],
    })
    assets = { sheet: refOf('sheet'), references: [refOf('ref-1')] }
    firstFrameAssets = { sheet: assets.sheet, references: [], firstFrame: refOf('first-frame') }
    for (const name of ['sheet', 'ref-1']) {
      await storage.put({
        key: `video-studio/generations/g/${name}.png`,
        body: Buffer.from(name),
        contentType: 'image/png',
      })
    }
  })

  it('正常完成后仅修改字幕并再次合成，复用同一素材且不提交', async () => {
    const submit = jest.spyOn(adapter, 'submit')
    const first = await jobs.generate(generation, assets)
    generation.shots[0]!.caption = '新字幕'
    generation.attempt++
    expect(await jobs.generate(generation, assets)).toEqual(first)
    expect(submit).toHaveBeenCalledTimes(1)
    expect([...clips.rows.values()][0]?.status).toBe(VideoClipStatus.SUCCEEDED)
    expect((await service.list(generation.id))[0]?.mediaUrl).toContain('/clips/')
  })

  it('剪辑拒绝跨任务素材、越界字幕和丢失文件，始终不补发生成请求', async () => {
    const submit = jest.spyOn(adapter, 'submit')
    const [clip] = await jobs.generate(generation, assets)
    const edit = { clipIds: [clip!.clipId!], captionsEnabled: true, keepAudio: false, captions: [] }
    const current = { ...generation, durationSec: 3, edit }
    await expect(jobs.loadForEdit(current)).resolves.toMatchObject([
      { shotIndex: 0, video: clip!.video },
    ])
    await expect(service.editSources({ ...current, id: 'another' }, edit)).rejects.toThrow(
      '素材缺失',
    )
    await expect(
      service.editSources(current, {
        ...edit,
        captions: [{ startSec: 2, endSec: 4, caption: '越界' }],
      }),
    ).rejects.toThrow('超出')
    jest.spyOn(storage, 'get').mockResolvedValueOnce(null)
    await expect(jobs.loadForEdit(current)).rejects.toThrow('丢失')
    expect(submit).toHaveBeenCalledTimes(1)
  })

  it('工作流升级仅改变结果保存位置时复用 v1 素材，不重复付费', async () => {
    const oldRequest = {
      ...adapter.prepare({ description: '阀门', durationSec: 3, aspectRatio: '9:16' }),
      provider: 'comfyui' as const,
      endpoint: 'http://comfy.test',
      workflowVersion: 'happywan-t2v-v1',
    }
    const legacy = clips.seed({
      generationId: generation.id,
      shotIndex: 0,
      request: oldRequest,
      inputHash: sha256(Buffer.from(JSON.stringify(oldRequest))),
      status: VideoClipStatus.SUCCEEDED,
      storageKey: 'saved.mp4',
    })
    jest
      .spyOn(adapter, 'prepare')
      .mockReturnValue({ ...oldRequest, workflowVersion: 'happywan-t2v-v2' })
    expect((await service.prepare(generation, assets))[0]?.id).toBe(legacy.id)
    expect(clips.rows.size).toBe(1)
  })

  it('提交响应丢失后记录未知，恢复只核对原任务', async () => {
    const submit = jest.spyOn(adapter, 'submit').mockRejectedValueOnce(new Error('timeout'))
    await expect(jobs.generate(generation, assets)).rejects.toThrow('待核对')
    expect([...clips.rows.values()][0]?.status).toBe(VideoClipStatus.UNKNOWN)
    const find = jest.spyOn(adapter, 'findSubmission')
    await jobs.generate(generation, assets)
    expect(find).toHaveBeenCalledTimes(1)
    expect(submit).toHaveBeenCalledTimes(1)
  })

  it('提交前状态已保存而进程退出，不再次提交', async () => {
    const [clip] = await service.prepare(generation, assets)
    clips.rows.get(clip!.id)!.status = VideoClipStatus.SUBMITTING
    const submit = jest.spyOn(adapter, 'submit')
    await jobs.generate(generation, assets)
    expect(submit).not.toHaveBeenCalled()
  })

  it('核对不到原任务时保持未知且禁止付费重做', async () => {
    const [clip] = await service.prepare(generation, assets)
    clips.rows.get(clip!.id)!.status = VideoClipStatus.UNKNOWN
    jest.spyOn(adapter, 'findSubmission').mockResolvedValue(null)
    const submit = jest.spyOn(adapter, 'submit')
    await expect(jobs.generate(generation, assets)).rejects.toThrow('未能确认')
    expect(submit).not.toHaveBeenCalled()
  })

  it('下载失败重试耗尽后仍保存外部引用，下一次只下载', async () => {
    const submit = jest.spyOn(adapter, 'submit')
    const download = jest
      .spyOn(adapter, 'getResult')
      .mockRejectedValue(new IntegrationError('video-gen', '下载失败', true))
    await expect(jobs.generate(generation, assets)).rejects.toThrow('下载失败')
    expect(download).toHaveBeenCalledTimes(3)
    expect([...clips.rows.values()][0]).toMatchObject({
      status: VideoClipStatus.GENERATED,
      error: '下载失败',
    })
    download.mockRestore()
    await jobs.generate(generation, assets)
    expect(submit).toHaveBeenCalledTimes(1)
  })

  it('明确生成失败不会隐式重新提交；指定该镜头后才创建新任务', async () => {
    const submit = jest.spyOn(adapter, 'submit')
    const status = jest
      .spyOn(adapter, 'getStatus')
      .mockResolvedValueOnce({ status: VideoClipStatus.FAILED, error: '节点失败' })
    await expect(jobs.generate(generation, assets)).rejects.toThrow('节点失败')
    await expect(jobs.generate(generation, assets)).rejects.toThrow('节点失败')
    expect(submit).toHaveBeenCalledTimes(1)
    generation.regenerateClipIds = [[...clips.rows.values()][0]!.id]
    status.mockRestore()
    await jobs.generate(generation, assets)
    await jobs.generate(generation, assets)
    expect(submit).toHaveBeenCalledTimes(2)
    expect(clips.rows.size).toBe(2)
  })

  it('任务选择的画质与模型进入快照，相同规格复用，改变规格才创建新素材', async () => {
    Object.assign(generation, { clipResolution: '1080P', clipModel: 'happywan-prime' })
    const [first] = await service.prepare(generation, assets)
    expect(first?.request).toMatchObject({ resolution: '1080P', model: 'happywan-prime' })
    expect((await service.prepare(generation, assets))[0]?.id).toBe(first?.id)
    generation.clipModel = 'happywan'
    const [second] = await service.prepare(generation, assets)
    expect(second?.id).not.toBe(first?.id)
    expect(clips.rows.size).toBe(2)
  })

  it('素材列表展示 ComfyUI 快照规格，旧快照按 720P 与 happywan 展示', async () => {
    const request = {
      description: '水杯',
      durationSec: 2,
      aspectRatio: '9:16' as const,
      provider: 'comfyui' as const,
      endpoint: 'http://comfy.test',
      workflowVersion: 'happywan-t2v-v1',
    }
    clips.seed({ generationId: generation.id, shotIndex: 0, request, storageKey: null })
    clips.seed({
      generationId: generation.id,
      shotIndex: 1,
      request: { ...request, resolution: '480P', model: 'happywan-prime' },
      storageKey: null,
    })
    clips.seed({
      generationId: generation.id,
      shotIndex: 2,
      request: { ...request, provider: 'mock' },
      storageKey: null,
    })
    const views = await service.list(generation.id)
    const byShot = new Map(views.map(view => [view.shotIndex, view]))
    expect(byShot.get(0)).toMatchObject({ resolution: '720P', model: 'happywan' })
    expect(byShot.get(1)).toMatchObject({ resolution: '480P', model: 'happywan-prime' })
    expect(byShot.get(2)).toMatchObject({ resolution: null, model: null })
  })

  it('静音快照不写入 audio，哈希与旧快照一致并继续复用；开启声音生成新素材并标记有声', async () => {
    const [silent] = await service.prepare(generation, assets)
    expect(silent?.request).not.toHaveProperty('audio')
    const silentClips = await jobs.generate(generation, assets)
    expect(silentClips[0]?.hasAudio).toBe(false)
    expect((await service.list(generation.id))[0]?.audio).toBe(false)

    generation.clipAudio = true
    generation.attempt++
    const [audible] = await service.prepare(generation, assets)
    expect(audible?.id).not.toBe(silent?.id)
    expect(audible?.request).toMatchObject({ audio: true })
    expect(audible?.request.description).toContain('不要背景音乐')
    expect(audible?.inputHash).not.toBe(silent?.inputHash)
    const audibleClips = await jobs.generate(generation, assets)
    expect(audibleClips[0]?.hasAudio).toBe(true)
    const views = await service.list(generation.id)
    expect(views.find(view => view.id === audible?.id)?.audio).toBe(true)
    expect(views.find(view => view.id === silent?.id)?.audio).toBe(false)

    generation.clipAudio = false
    expect((await service.prepare(generation, assets))[0]?.id).toBe(silent?.id)
  })

  it('切换字幕开关只影响合成，开启、关闭与旧任务都复用同一份素材', async () => {
    const [legacy] = await service.prepare(generation, assets)
    generation.captionsEnabled = false
    const [plain] = await service.prepare(generation, assets)
    expect(plain?.id).toBe(legacy?.id)
    expect(plain?.inputHash).toBe(legacy?.inputHash)
    generation.captionsEnabled = true
    expect((await service.prepare(generation, assets))[0]?.id).toBe(legacy?.id)
  })

  it('任务已被新渲染取代时不提交新镜头', async () => {
    const stale = { ...generation, attempt: 0 }
    const submit = jest.spyOn(adapter, 'submit')
    await expect(jobs.generate(stale, assets)).rejects.toThrow('已被新任务取代')
    expect(submit).not.toHaveBeenCalled()
  })

  it('所有镜头先规划，超长镜头在任何付费提交前失败', async () => {
    generation.shots.push({ startSec: 3, endSec: 50, visual: '长镜头', caption: '' })
    const submit = jest.spyOn(adapter, 'submit')
    await expect(jobs.generate(generation, assets)).rejects.toThrow('45 秒')
    expect(submit).not.toHaveBeenCalled()
    expect(clips.rows.size).toBe(0)
  })

  it('参考图进入生成快照：设定图与参考图按序随提交传递，提示词编号与图片一致', async () => {
    const submit = jest.spyOn(adapter, 'submit')
    await jobs.generate(generation, assets)
    const request = submit.mock.calls[0]?.[0]
    expect(request?.references).toEqual([assets.sheet, ...assets.references])
    expect(request?.description).toContain('图1 是产品三视图设定图')
    expect(request?.description).toContain('图2 是补充参考图')
    expect(request?.description).toContain('水杯近景')
    expect((submit.mock.calls[0] as unknown[])?.[2]).toEqual({
      references: [Buffer.from('sheet'), Buffer.from('ref-1')],
    })
    const [again] = await service.prepare(generation, assets)
    expect(again?.id).toBe([...clips.rows.values()][0]?.id)
  })

  it('首帧模式下第一段只带首帧，其余段仍带参考图；首帧进入快照生成新素材', async () => {
    generation.shots.push({ startSec: 3, endSec: 5, visual: '全景', caption: '' })
    const [plain] = await service.prepare(generation, assets)
    generation.clipGuideMode = VideoClipGuideMode.FIRST_FRAME
    const planned = await service.prepare(generation, firstFrameAssets)
    expect(planned[0]?.request).toMatchObject({ firstFrame: firstFrameAssets.firstFrame })
    expect(planned[0]?.request).not.toHaveProperty('references')
    expect(planned[1]?.request.references).toEqual([assets.sheet])
    expect(planned[0]?.inputHash).not.toBe(plain?.inputHash)
    expect((await service.prepare(generation, firstFrameAssets))[0]?.id).toBe(planned[0]?.id)
    expect(clips.rows.size).toBe(4)
  })

  it('首帧字节随提交传给生成服务；首帧缺失时镜头退回 pending，补齐后可安全重新提交', async () => {
    generation.clipGuideMode = VideoClipGuideMode.FIRST_FRAME
    const submit = jest.spyOn(adapter, 'submit')
    await expect(jobs.generate(generation, firstFrameAssets)).rejects.toBeInstanceOf(
      VideoGenAssetError,
    )
    const [clip] = [...clips.rows.values()]
    expect(clip).toMatchObject({
      status: VideoClipStatus.PENDING,
      error: expect.stringContaining('首帧图片不存在'),
    })
    expect(submit).not.toHaveBeenCalled()

    await storage.put({
      key: firstFrameAssets.firstFrame!.key,
      body: Buffer.from('first-frame'),
      contentType: 'image/png',
    })
    await jobs.generate(generation, firstFrameAssets)
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ firstFrame: firstFrameAssets.firstFrame }),
      expect.any(String),
      { firstFrame: Buffer.from('first-frame') },
    )
    expect(clips.rows.get(clip!.id)?.status).toBe(VideoClipStatus.SUCCEEDED)
  })

  it('生成服务返回素材错误（如上传图片失败）时镜头退回 pending 并记录原因', async () => {
    jest
      .spyOn(adapter, 'submit')
      .mockRejectedValueOnce(new VideoGenAssetError('参考图上传 ComfyUI 失败', true))
    await expect(jobs.generate(generation, assets)).rejects.toThrow('参考图上传 ComfyUI 失败')
    expect([...clips.rows.values()][0]).toMatchObject({
      status: VideoClipStatus.PENDING,
      error: '参考图上传 ComfyUI 失败',
    })
  })

  it('整段生成只产一段素材（WHOLE_VIDEO_SHOT_INDEX），提示词带时间轴', async () => {
    generation.clipSplitMode = VideoClipSplitMode.SINGLE
    generation.shots.push({ startSec: 3, endSec: 6, visual: '全景收尾', caption: '' })
    const submit = jest.spyOn(adapter, 'submit')
    const result = await jobs.generate(generation, assets)
    expect(result.map(clip => clip.shotIndex)).toEqual([WHOLE_VIDEO_SHOT_INDEX])
    expect(submit).toHaveBeenCalledTimes(1)
    const request = submit.mock.calls[0]?.[0]
    expect(request?.durationSec).toBe(6)
    expect(request?.description).toContain('0–3 秒：水杯近景')
    expect(request?.description).toContain('3–6 秒：全景收尾')
    expect([...clips.rows.values()][0]?.shotIndex).toBe(WHOLE_VIDEO_SHOT_INDEX)
  })

  it('不足两秒向上生成并由合成器裁切，负面词进入快照，字幕不进入', () => {
    const [clip] = planClipInputs({
      shots: [{ startSec: 0, endSec: 1.3, visual: '水杯', caption: '不要进入提示词' }],
      videoPrompt: '写实',
      negativePrompt: '文字',
      aspectRatio: '1:1',
      splitMode: VideoClipSplitMode.PER_SHOT,
      guideMode: VideoClipGuideMode.REFERENCE,
      audio: false,
    })
    expect(clip).toEqual({
      shotIndex: 0,
      input: {
        description: '水杯\n写实\nAvoid: 文字',
        durationSec: 2,
        aspectRatio: '1:1',
      },
    })
  })
})
