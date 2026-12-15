/**
 * @file 镜头素材恢复测试
 * @description 用离线替身验证分组范围、镜头复用、授权与未知提交核对、失败预检、重做、查单容错、下载恢复、并发查单异常时的结果复用与中断接手、声画设置与剪辑素材归属。
 */
import {
  VideoClipGuideMode,
  VideoClipSplitMode,
  VideoClipStatus,
  VideoGenerationStatus,
  WHOLE_VIDEO_SHOT_INDEX,
} from '@knowframe/shared'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { IntegrationError } from '@integrations/integration.error'
import { VideoGenAssetError } from '@integrations/video-gen/video-gen.error'
import { sha256 } from '@utils/hash.util'
import { MockVideoGenAdapter } from './video-gen.fake'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import * as frames from '../media/tail-frame'
import { safeRecovery } from '../clips/clip-recovery.service'
import { ClipImageFitter } from '../clips/clip-image-fitter'
import { VideoClipJobService } from '../clips/video-clip-job.service'
import { retainSlotClipRows, VideoClipService } from '../clips/video-clip.service'
import {
  type ClipImageRef,
  type ClipPlanAssets,
  paddedImageKey,
  planClipInputs,
} from '../clips/clip-plan'
import type { VideoClipEntity } from '../entities/video-clip.entity'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import { fakeConfig, InMemoryRepository } from './video-studio.fakes'

const refOf = (name: string): ClipImageRef => ({
  key: `video-studio/generations/g/${name}.png`,
  sha256: sha256(Buffer.from(name)),
  extension: 'png',
})

class LockedClipRepository extends InMemoryRepository<VideoClipEntity> {
  private pending = Promise.resolve()
  readonly manager = {
    transaction: <T>(
      run: (manager: { getRepository: () => LockedClipRepository }) => Promise<T>,
    ) => {
      const result = this.pending.then(() => run({ getRepository: () => this }))
      this.pending = result.then(
        () => undefined,
        () => undefined,
      )
      return result
    },
  }
}

describe('镜头生成与恢复', () => {
  let clips: InMemoryRepository<VideoClipEntity>
  let generations: InMemoryRepository<VideoGenerationEntity>
  let adapter: MockVideoGenAdapter
  let storage: MockStorageAdapter
  let fitter: ClipImageFitter
  let service: VideoClipService
  let jobs: VideoClipJobService
  let generation: VideoGenerationEntity
  let assets: ClipPlanAssets & { sheet: ClipImageRef }
  let firstFrameAssets: ClipPlanAssets

  beforeEach(async () => {
    clips = new LockedClipRepository()
    generations = new InMemoryRepository<VideoGenerationEntity>()
    adapter = new MockVideoGenAdapter()
    storage = new MockStorageAdapter()
    service = new VideoClipService(clips as never, adapter, storage)
    fitter = new ClipImageFitter(storage, { pad: jest.fn() } as never)
    jobs = new VideoClipJobService(
      clips as never,
      generations as never,
      adapter,
      storage,
      service,
      fakeConfig({
        COMFYUI_GENERATION_TIMEOUT_MS: 1000,
        COMFYUI_POLL_INTERVAL_MS: 1,
        VIDEO_GEN_POLL_ERROR_TOLERANCE_MS: 0,
      }),
      fitter,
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

  it('按当前企业读取单次秒数上限，超过上限不登记待提交素材', async () => {
    const id = '00000000-0000-4000-8000-000000000001'
    const limited = new VideoClipService(
      clips as never,
      adapter,
      storage,
      fakeConfig({ VIDEO_WORKSPACE_MAX_NEW_SECONDS: { [id]: 2 }, VIDEO_CLIP_MAX_NEW_SECONDS: 100 }),
    )
    await runInWorkspace(id, async () => {
      expect((await limited.preview(generation, assets)).maxNewSeconds).toBe(2)
      await expect(limited.prepare(generation, assets, [0])).rejects.toThrow('超过企业')
      expect(clips.rows.size).toBe(0)
    })
    expect((await limited.preview(generation, assets)).maxNewSeconds).toBe(100)
  })

  it('长片必须逐段确认，未确认不提交，已完成的 12 段按需加载并复用', async () => {
    generation.durationSec = 120
    generation.clipSplitMode = VideoClipSplitMode.SMART
    generation.shots = Array.from({ length: 24 }, (_, i) => ({
      startSec: i * 5,
      endSec: i * 5 + 5,
      visual: '工厂 ' + i,
      caption: '',
    }))
    const submit = jest.spyOn(adapter, 'submit')
    const plan = await service.preview(generation, assets)
    expect(plan.items).toHaveLength(12)
    await expect(jobs.generate(generation, assets)).rejects.toThrow('超出')
    expect(submit).not.toHaveBeenCalled()
    const rows = await jobs.generate(
      generation,
      assets,
      plan.items.map(s => s.shotIndex),
    )
    expect(submit).toHaveBeenCalledTimes(12)
    expect(rows.every(c => typeof c.video === 'function')).toBe(true)
    expect(await jobs.generate(generation, assets, [])).toHaveLength(12)
    expect(submit).toHaveBeenCalledTimes(12)
  })

  it.each(['tail', 'context'])(
    '按上游版本承接 %s，真实摘要交给适配器，重做前段必须重新确认后段',
    async entryGuide => {
      generation.shots.push({ startSec: 3, endSec: 6, caption: '', visual: '拉远', entryGuide })
      const extract = jest
        .spyOn(frames, 'extractTailFrame')
        .mockResolvedValue(Buffer.from('tail-png'))
      const submit = jest.spyOn(adapter, 'submit')
      try {
        const plan = await service.preview(generation, assets)
        expect(safeRecovery(plan)).toBe(false)
        const ready = await jobs.generate(generation, assets, [0, 1])
        expect(extract).toHaveBeenCalledTimes(1)
        const request = submit.mock.calls[1]![0]
        const image = entryGuide === 'tail' ? request.firstFrame : request.references?.at(-1)
        expect(image?.sha256).toBe(sha256(Buffer.from('tail-png')))
        expect(request.references?.length).toBe(entryGuide === 'tail' ? undefined : 3)
        expect(request).not.toHaveProperty('previousClipId')
        const reuse = await service.preview(generation, assets)
        expect(reuse.items.map(i => i.action)).toEqual(['reuse', 'reuse'])
        expect(safeRecovery(reuse)).toBe(true)
        const moved = { ...assets, sheet: { ...assets.sheet, key: 'relocated.png' } }
        expect((await service.preview(generation, moved)).items.map(i => i.action)).toEqual([
          'reuse',
          'reuse',
        ])
        await jobs.generate(generation, assets, [])
        expect(submit).toHaveBeenCalledTimes(2)
        generation.regenerateClipIds = [ready[0]!.clipId!]
        expect((await service.preview(generation, assets)).items.map(i => i.action)).toEqual([
          'redo',
          'create',
        ])
        await expect(jobs.generate(generation, assets, [0])).rejects.toThrow('超出')
        expect(submit).toHaveBeenCalledTimes(2)
      } finally {
        extract.mockRestore()
      }
    },
  )
  it('抽帧失败不提交后段，恢复时复用已完成的前段', async () => {
    generation.shots.push({
      startSec: 3,
      endSec: 6,
      caption: '',
      visual: '切近景',
      entryGuide: 'tail',
    })
    const extract = jest
      .spyOn(frames, 'extractTailFrame')
      .mockRejectedValueOnce(new Error('抽帧失败'))
      .mockResolvedValue(Buffer.from('ok'))
    const submit = jest.spyOn(adapter, 'submit')
    try {
      await expect(jobs.generate(generation, assets, [0, 1])).rejects.toThrow('抽帧失败')
      expect(submit).toHaveBeenCalledTimes(1)
      await expect(jobs.generate(generation, assets, [])).rejects.toThrow('超出')
      await jobs.generate(generation, assets, [1])
      expect(submit).toHaveBeenCalledTimes(2)
    } finally {
      extract.mockRestore()
    }
  })
  it('仅允许从本任务参考图中指定关键帧', async () => {
    generation.shots.push({
      startSec: 3,
      endSec: 6,
      caption: '',
      visual: '新机位',
      entryGuide: 'bbb',
    })
    await expect(service.preview(generation, assets)).rejects.toThrow('关键帧')
    const rows = await service.prepare(generation, { ...assets, referenceIds: ['bbb'] })
    expect(rows[1]?.request.firstFrame).toEqual(assets.references[0])
    expect(rows[1]?.request.references).toBeUndefined()
  })
  it('智能分组以首镜授权，预估、保存和列表包含范围且供应商始终只收到生成参数', async () => {
    generation.clipSplitMode = VideoClipSplitMode.SMART
    generation.shots.push(
      { startSec: 3, endSec: 5, visual: '水杯细节', caption: '字幕二' },
      { startSec: 5, endSec: 7, visual: '举起水杯', caption: '字幕三' },
    )
    const submit = jest.spyOn(adapter, 'submit')
    const prepare = jest.spyOn(adapter, 'prepare')
    const plan = await service.preview(generation, assets)
    expect(plan.items).toEqual([
      { shotIndex: 0, shotEndIndex: 2, action: 'create', durationSec: 7, clipId: null },
    ])
    await expect(jobs.generate(generation, assets, [1])).rejects.toThrow('镜头 1–3')
    expect(clips.rows.size).toBe(0)
    const [first] = await jobs.generate(generation, assets, [0])
    expect(clips.rows.get(first!.clipId!)!.request.shotEndIndex).toBe(2)
    expect((await service.list(generation.id))[0]).toMatchObject({ shotIndex: 0, shotEndIndex: 2 })
    expect(prepare.mock.calls.every(([input]) => !('shotEndIndex' in input))).toBe(true)
    expect(submit.mock.calls[0]![0]).not.toHaveProperty('shotEndIndex')
    generation.shots[1]!.caption = '修改字幕'
    expect((await service.preview(generation, assets)).items[0]).toMatchObject({
      action: 'reuse',
      shotEndIndex: 2,
    })
    await jobs.generate(generation, assets, [])
    expect(submit).toHaveBeenCalledTimes(1)
    const moved = { ...assets, sheet: { ...assets.sheet, key: 'moved.png' } }
    expect((await service.preview(generation, moved)).items[0]?.action).toBe('reuse')
    generation.shots[2]!.startNewGroup = true
    const changed = await service.preview(generation, assets)
    expect(changed.items).toMatchObject([
      { shotIndex: 0, shotEndIndex: 1, action: 'create' },
      { shotIndex: 2, action: 'create' },
    ])
    expect(changed.items[1]).not.toHaveProperty('shotEndIndex')
    await expect(jobs.generate(generation, assets, [0])).rejects.toThrow('镜头 3')
    expect(submit).toHaveBeenCalledTimes(1)
  })

  it('分组范围也参与复用匹配，图片内容相同也不复用末镜不同的记录', async () => {
    generation.clipSplitMode = VideoClipSplitMode.SMART
    generation.shots.push({ startSec: 3, endSec: 6, visual: '水杯细节', caption: '' })
    const [pending] = await service.prepare(generation, assets)
    const row = clips.rows.get(pending!.id)!
    expect(row.request.shotEndIndex).toBe(1)
    row.request.shotEndIndex = 2
    expect((await service.preview(generation, assets)).items[0]?.clipId).toBeNull()
  })

  it('计划按有效计费时长计算，既不创建镜头，也不读取文件或联系服务商', async () => {
    generation.shots[0]!.endSec = 1.2
    generation.shots.push({ startSec: 1.2, endSec: 4.8, visual: '全景', caption: '字幕' })
    const fetchImage = jest.spyOn(storage, 'get')
    const submit = jest.spyOn(adapter, 'submit')
    const query = jest.spyOn(adapter, 'findSubmission')
    const read = jest.spyOn(adapter, 'getStatus')
    const plan = await service.preview(generation, assets)
    expect(plan.items).toEqual([
      { shotIndex: 0, durationSec: 2, action: 'create', clipId: null },
      { shotIndex: 1, durationSec: 4, action: 'create', clipId: null },
    ])
    generation.clipSplitMode = VideoClipSplitMode.SINGLE
    expect((await service.preview(generation, assets)).items).toEqual([
      { shotIndex: WHOLE_VIDEO_SHOT_INDEX, durationSec: 5, action: 'create', clipId: null },
    ])
    expect(fetchImage).not.toHaveBeenCalled()
    expect(submit).not.toHaveBeenCalled()
    expect(query).not.toHaveBeenCalled()
    expect(read).not.toHaveBeenCalled()
    expect(clips.rows.size).toBe(0)
  })

  it('只读预估针对同一请求快照分别标识待提交、核对、恢复、复用、明确失败和手动重做', async () => {
    const [saved] = await service.prepare(generation, assets)
    const row = clips.rows.get(saved!.id)!
    const initial = { generationId: generation.id, shotIndex: 0 }
    const preview = async (): Promise<string> =>
      (await service.preview(generation, assets)).items[0]!.action
    expect(await preview()).toBe('create')
    for (const status of [VideoClipStatus.SUBMITTING, VideoClipStatus.UNKNOWN]) {
      row.status = status
      expect(await preview()).toBe('unknown')
    }
    row.externalId = 'original'
    for (const status of [VideoClipStatus.GENERATED, VideoClipStatus.RUNNING]) {
      row.status = status
      expect(await preview()).toBe('resume')
    }
    row.status = VideoClipStatus.FAILED
    expect(await preview()).toBe('failed')
    row.status = VideoClipStatus.SUCCEEDED
    row.storageKey = 'clip.mp4'
    expect(await preview()).toBe('reuse')
    generation.regenerateClipIds = [row.id]
    expect(await preview()).toBe('redo')
    row.status = VideoClipStatus.FAILED
    expect(await preview()).toBe('redo')
    generation.clipAudio = true
    expect(await preview()).toBe('create')
    expect(row).toMatchObject(initial)
    expect(clips.rows.size).toBe(1)
  })

  it('已补白的设定图按原图哈希关联，预估复用与实际生成计划一致', async () => {
    const fitted = {
      ...assets,
      sheet: {
        ...assets.sheet,
        key: paddedImageKey(generation.id, assets.sheet),
        sha256: sha256(Buffer.from('padded')),
      },
    }
    const [saved] = await service.prepare(generation, fitted)
    const row = clips.rows.get(saved!.id)!
    row.status = VideoClipStatus.SUCCEEDED
    row.storageKey = 'clip.mp4'
    const get = jest.spyOn(storage, 'get')
    const plan = await service.preview(generation, assets)
    expect(plan.items[0]).toMatchObject({ action: 'reuse', clipId: row.id })
    expect((await service.prepare(generation, fitted))[0]?.id).toBe(plan.items[0]!.clipId)
    const changed = await service.preview(generation, { ...assets, sheet: refOf('other') })
    expect(changed.items[0]).toMatchObject({ action: 'create', clipId: null })
    expect(get).not.toHaveBeenCalled()
    expect(clips.rows.size).toBe(1)
  })

  it('同内容的参考图换地址仍复用，图片顺序、实际内容或模型参数变化时另行预估', async () => {
    const submit = jest.spyOn(adapter, 'submit')
    const first = await jobs.generate(generation, assets, [0])
    const row = [...clips.rows.values()][0]!
    // 模拟 PostgreSQL jsonb 调整字段排序。
    row.request = Object.fromEntries(Object.entries(row.request).reverse()) as typeof row.request
    const moved = {
      ...assets,
      references: assets.references.map(ref => ({ ...ref, key: 'reuploaded.png' })),
    }
    expect((await service.preview(generation, moved)).items[0]).toMatchObject({
      action: 'reuse',
      clipId: row.id,
    })
    expect(await jobs.generate(generation, moved, [])).toEqual(first)
    expect(submit).toHaveBeenCalledTimes(1)
    expect(clips.rows.size).toBe(1)
    for (const changed of [
      { ...moved, references: [refOf('changed')] },
      { sheet: moved.references[0]!, references: [moved.sheet] },
    ])
      expect((await service.preview(generation, changed)).items[0]?.action).toBe('create')
    generation.clipAudio = true
    expect((await service.preview(generation, moved)).items[0]?.action).toBe('create')
  })

  it('首帧同内容重新上传后只核对原 UNKNOWN 镜头，不新提交', async () => {
    generation.clipGuideMode = VideoClipGuideMode.FIRST_FRAME
    const [saved] = await service.prepare(generation, firstFrameAssets)
    clips.rows.get(saved!.id)!.status = VideoClipStatus.UNKNOWN
    const moved = {
      ...firstFrameAssets,
      firstFrame: { ...firstFrameAssets.firstFrame!, key: 'replaced.png' },
    }
    const submit = jest.spyOn(adapter, 'submit')
    const find = jest.spyOn(adapter, 'findSubmission')
    expect((await service.preview(generation, moved)).items[0]).toMatchObject({
      action: 'unknown',
      clipId: saved!.id,
    })
    await jobs.generate(generation, moved, [])
    expect(find).toHaveBeenCalledTimes(1)
    expect(submit).not.toHaveBeenCalled()
    expect(clips.rows.size).toBe(1)
  })

  it('实际补边后增加了新提交镜头时整批中止，连已获同意的镜头也不提交', async () => {
    generation.shots.push({ startSec: 3, endSec: 5, visual: '近景', caption: '注释' })
    const submit = jest.spyOn(adapter, 'submit')
    await jobs.generate(generation, assets, [0, 1])
    generation.shots[0]!.visual = '改动镜头'
    expect((await service.preview(generation, assets)).items.map(row => row.action)).toEqual([
      'create',
      'reuse',
    ])
    jest.spyOn(fitter, 'fitAssets').mockResolvedValue({ ...assets, sheet: refOf('new-pad') })
    await expect(jobs.generate(generation, assets, [0])).rejects.toThrow('镜头 2')
    expect(clips.rows.size).toBe(2)
    expect(submit).toHaveBeenCalledTimes(2)
  })

  it('整段生成使用整段编号，空授权允许复用、禁止重做', async () => {
    generation.clipSplitMode = VideoClipSplitMode.SINGLE
    const submit = jest.spyOn(adapter, 'submit')
    await expect(jobs.generate(generation, assets, [0])).rejects.toThrow('整段')
    const [first] = await jobs.generate(generation, assets, [WHOLE_VIDEO_SHOT_INDEX])
    await jobs.generate(generation, assets, [])
    generation.regenerateClipIds = [first!.clipId!]
    await expect(jobs.generate(generation, assets, [])).rejects.toThrow('重新预览')
    expect(submit).toHaveBeenCalledTimes(1)
    await jobs.generate(generation, assets, [WHOLE_VIDEO_SHOT_INDEX])
    expect(submit).toHaveBeenCalledTimes(2)
  })

  it('即使预检后返回了待提交行，调用模型前仍核对本轮确认范围', async () => {
    const pending = await service.prepare(generation, assets)
    jest.spyOn(service, 'prepare').mockResolvedValueOnce(pending)
    const submit = jest.spyOn(adapter, 'submit')
    await expect(jobs.generate(generation, assets, [])).rejects.toThrow('重新预览')
    expect(submit).not.toHaveBeenCalled()
    expect(clips.rows.get(pending[0]!.id)?.status).toBe(VideoClipStatus.PENDING)
  })

  it('分镜资源从只读计划到补边后生成使用一致的图号，改显示文件名仍复用镜头', async () => {
    const imageId = '1ec2ff10-34d2-4a60-9974-cf115ea82177'
    const bound = { ...assets, referenceIds: [imageId] }
    const resource = { kind: 'prop' as const, name: '水杯', imageId, fileName: '私有图片.png' }
    generation.shots[0]!.resources = [resource]
    expect((await service.preview(generation, bound)).items[0]?.action).toBe('create')
    const submit = jest.spyOn(adapter, 'submit')
    await jobs.generate(generation, bound, [0])
    const request = submit.mock.calls[0]![0]
    expect(request.description).toContain('道具「水杯」参照图2')
    expect(JSON.stringify(request)).not.toContain(imageId)
    expect(JSON.stringify(request)).not.toContain(resource.fileName)
    resource.fileName = '改名.png'
    expect((await service.preview(generation, bound)).items[0]?.action).toBe('reuse')
    await jobs.generate(generation, bound, [])
    expect(submit).toHaveBeenCalledTimes(1)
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

  it('恢复与剪辑保持分镜组范围和原声，相同起点的单镜或其他分组不能混用', async () => {
    const submit = jest.spyOn(adapter, 'submit')
    generation.clipSplitMode = VideoClipSplitMode.SMART
    generation.clipAudio = true
    generation.shots.push(
      { startSec: 3, endSec: 6, visual: '细节', caption: '乙' },
      { startSec: 6, endSec: 9, visual: '远景', caption: '丙', startNewGroup: true },
    )
    const generated = await jobs.generate(generation, assets, [0, 2])
    expect(generated).toMatchObject([
      { shotIndex: 0, shotEndIndex: 1, hasAudio: true },
      { shotIndex: 2, hasAudio: true },
    ])
    expect(await jobs.generate(generation, assets, [])).toEqual(generated)
    const clipIds = generated.map(clip => clip.clipId!)
    const edit = { clipIds, captionsEnabled: true, keepAudio: true, captions: [] }
    await expect(jobs.loadForEdit({ ...generation, edit })).resolves.toEqual(generated)
    const row = clips.rows.get(clipIds[0]!)!
    for (const previousEnd of [undefined, 2]) {
      row.request.shotEndIndex = previousEnd
      await expect(service.editSources(generation, edit)).rejects.toThrow('不匹配')
    }
    row.request.shotEndIndex = 1
    const perShot = { ...generation, clipSplitMode: VideoClipSplitMode.PER_SHOT }
    await expect(service.editSources(perShot, edit)).rejects.toThrow('每个片段')
    await expect(
      service.editSources(perShot, { ...edit, clipIds: [row.id, row.id, clipIds[1]!] }),
    ).rejects.toThrow('不匹配')
    expect(submit).toHaveBeenCalledTimes(2)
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

  it('查单短暂失败在容忍时长内继续轮询，不中断整轮', async () => {
    const tolerant = new VideoClipJobService(
      clips as never,
      generations as never,
      adapter,
      storage,
      service,
      fakeConfig({
        COMFYUI_GENERATION_TIMEOUT_MS: 5000,
        COMFYUI_POLL_INTERVAL_MS: 1,
        VIDEO_GEN_POLL_ERROR_TOLERANCE_MS: 60_000,
      }),
      fitter,
    )
    const flaky = new IntegrationError('video-gen', '百炼查询超时或响应异常：连接被对方重置', true)
    const status = jest.spyOn(adapter, 'getStatus')
    for (let i = 0; i < 5; i++) status.mockRejectedValueOnce(flaky)
    const submit = jest.spyOn(adapter, 'submit')
    await expect(tolerant.generate(generation, assets)).resolves.toHaveLength(1)
    expect(status).toHaveBeenCalledTimes(6)
    expect(submit).toHaveBeenCalledTimes(1)
    expect([...clips.rows.values()][0]?.status).toBe(VideoClipStatus.SUCCEEDED)
  })

  it('人工渲染与巡检同时查到生成完成时只下载并写入一次', async () => {
    const [clip] = await service.prepare(generation, assets)
    const row = clips.rows.get(clip!.id)!
    Object.assign(row, { status: VideoClipStatus.RUNNING, externalId: 'task-1' })
    let release!: () => void
    const both = new Promise<void>(resolve => {
      release = resolve
    })
    const lookup = jest.spyOn(clips, 'findOne')
    let checks = 0
    jest.spyOn(adapter, 'getStatus').mockImplementation(async () => {
      if (++checks === 2) release()
      await both
      return { status: VideoClipStatus.GENERATED }
    })
    const download = jest.spyOn(adapter, 'getResult')
    const put = jest.spyOn(storage, 'put')
    const [orphan, rendered] = await Promise.all([
      jobs.settleOrphan({ ...row }),
      jobs.generate(generation, assets),
    ])
    expect(lookup).toHaveBeenCalledWith({
      where: { id: row.id, externalId: 'task-1' },
      lock: { mode: 'pessimistic_write' },
    })
    expect(orphan).toBe('succeeded')
    expect(rendered[0]?.video).toEqual(await storage.get(row.storageKey!))
    expect(row.status).toBe(VideoClipStatus.SUCCEEDED)
    expect(download).toHaveBeenCalledTimes(1)
    expect(put).toHaveBeenCalledTimes(1)
  })

  it.each([false, true])(
    '人工查单期间巡检已保存素材，查单异常仍采用结果（retryable=%s）',
    async retryable => {
      const [clip] = await service.prepare(generation, assets)
      const row = clips.rows.get(clip!.id)!
      Object.assign(row, { status: VideoClipStatus.RUNNING, externalId: 'task-1' })
      const snapshot = { ...row }
      jest.spyOn(adapter, 'getStatus').mockImplementationOnce(async () => {
        expect(await jobs.settleOrphan(snapshot)).toBe('succeeded')
        throw new IntegrationError('video-gen', '查单异常', retryable)
      })
      const download = jest.spyOn(adapter, 'getResult')
      const put = jest.spyOn(storage, 'put')
      const [rendered] = await jobs.generate(generation, assets, [])
      expect(rendered?.video).toEqual(await storage.get(row.storageKey!))
      expect(row).toMatchObject({ status: VideoClipStatus.SUCCEEDED, error: null })
      expect(download).toHaveBeenCalledTimes(1)
      expect(put).toHaveBeenCalledTimes(1)
    },
  )

  it('下载方中断释放行锁后巡检接手 generated 镜头', async () => {
    const [clip] = await service.prepare(generation, assets)
    const row = clips.rows.get(clip!.id)!
    Object.assign(row, { status: VideoClipStatus.RUNNING, externalId: 'task-1' })
    jest.spyOn(adapter, 'getResult').mockRejectedValueOnce(new Error('下载中断'))
    expect(await jobs.settleOrphan({ ...row })).toBe('failed')
    expect(row.status).toBe(VideoClipStatus.GENERATED)
    const status = jest
      .spyOn(adapter, 'getStatus')
      .mockRejectedValue(new IntegrationError('video-gen', '厂商查单不可用', false))
    const stale = { ...row, status: VideoClipStatus.RUNNING }
    expect(await jobs.settleOrphan(stale)).toBe('succeeded')
    expect(await jobs.settleOrphan({ ...row })).toBe('succeeded')
    expect(status).not.toHaveBeenCalled()
    expect(row.status).toBe(VideoClipStatus.SUCCEEDED)
  })

  it('中断巡检只查单取回，不提交也不推进生成任务', async () => {
    const [clip] = await service.prepare(generation, assets)
    const row = clips.rows.get(clip!.id)!
    Object.assign(row, { status: VideoClipStatus.RUNNING, externalId: 'task-1' })
    generation.status = VideoGenerationStatus.SCRIPTED
    const submit = jest.spyOn(adapter, 'submit')
    await expect(jobs.settleOrphan(row)).resolves.toBe('succeeded')
    expect(submit).not.toHaveBeenCalled()
    expect(row.status).toBe(VideoClipStatus.SUCCEEDED)
    expect(await storage.get(row.storageKey!)).toBeTruthy()
    expect(generations.rows.get(generation.id)?.status).toBe(VideoGenerationStatus.SCRIPTED)
  })

  it('中断巡检遇到仍在执行或可重试错误时保持执行中，明确失败时标记失败', async () => {
    const [clip] = await service.prepare(generation, assets)
    const row = clips.rows.get(clip!.id)!
    Object.assign(row, { status: VideoClipStatus.RUNNING, externalId: 'task-1' })
    const status = jest
      .spyOn(adapter, 'getStatus')
      .mockResolvedValueOnce({ status: VideoClipStatus.RUNNING })
      .mockRejectedValueOnce(new IntegrationError('video-gen', '网络抖动', true))
      .mockResolvedValueOnce({ status: VideoClipStatus.FAILED, error: '厂商失败' })
    await expect(jobs.settleOrphan(row)).resolves.toBe('running')
    await expect(jobs.settleOrphan(row)).resolves.toBe('running')
    expect(row).toMatchObject({ status: VideoClipStatus.RUNNING, error: '网络抖动' })
    await expect(jobs.settleOrphan(row)).resolves.toBe('failed')
    expect(row).toMatchObject({ status: VideoClipStatus.FAILED, error: '厂商失败' })
    status.mockRestore()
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

  it('后段已明确失败时先阻止整个批次，不能先提交新的前段或创建待处理记录', async () => {
    generation.shots.push({ startSec: 3, endSec: 6, visual: '产品全貌', caption: '结尾' })
    const [, saved] = await service.prepare(generation, assets)
    const last = clips.rows.get(saved!.id)!
    last.status = VideoClipStatus.FAILED
    last.error = '服务商拒绝'
    generation.shots[0]!.visual = '更换镜头'
    const submit = jest.spyOn(adapter, 'submit')
    await expect(jobs.generate(generation, assets)).rejects.toThrow('镜头 2 上次生成失败')
    expect(submit).not.toHaveBeenCalled()
    expect(clips.rows.size).toBe(2)
    generation.regenerateClipIds = [last.id]
    await expect(jobs.generate(generation, assets)).resolves.toHaveLength(2)
    expect(submit).toHaveBeenCalledTimes(2)
  })

  it('先恢复后段的待核对请求，成功后才提交前段并按时间轴交付', async () => {
    generation.shots.push({ startSec: 3, endSec: 6, visual: '产品全貌', caption: '结尾' })
    const [, saved] = await service.prepare(generation, assets)
    const last = clips.rows.get(saved!.id)!
    last.status = VideoClipStatus.UNKNOWN
    const find = jest.spyOn(adapter, 'findSubmission').mockResolvedValueOnce(null)
    const submit = jest.spyOn(adapter, 'submit')
    await expect(jobs.generate(generation, assets)).rejects.toThrow('未能确认')
    expect(submit).not.toHaveBeenCalled()
    find.mockRestore()
    const output = await jobs.generate(generation, assets)
    expect(output.map(item => item.shotIndex)).toEqual([0, 1])
    expect(submit).toHaveBeenCalledTimes(1)
  })

  it('勾选重做只接受本任务中明确成功或失败的素材，拒绝重复勾选', async () => {
    jest.spyOn(service, 'engine', 'get').mockReturnValue({ id: 'test', label: '测试引擎' })
    const [saved] = await service.prepare(generation, assets)
    const clip = clips.rows.get(saved!.id)!
    await expect(service.validateRender(generation, [clip.id])).rejects.toThrow('状态未知')
    clip.status = VideoClipStatus.SUCCEEDED
    await expect(service.validateRender(generation, [clip.id, clip.id])).rejects.toThrow(
      '只能勾选一次',
    )
    await expect(
      service.validateRender({ ...generation, id: 'another' }, [clip.id]),
    ).rejects.toThrow('只能重做')
    await expect(service.validateRender(generation, [clip.id])).resolves.toBeUndefined()
    clip.status = VideoClipStatus.FAILED
    await expect(service.validateRender(generation, [clip.id])).resolves.toBeUndefined()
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
    expect(clips.rows.size).toBe(0)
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

  it('提交前读取存储超时保留待提交状态，恢复后只提交一次', async () => {
    jest.spyOn(fitter, 'fitAssets').mockResolvedValue(assets)
    jest.spyOn(storage, 'get').mockRejectedValueOnce(new Error('读取存储超时'))
    const submit = jest.spyOn(adapter, 'submit')
    await expect(jobs.generate(generation, assets)).rejects.toThrow('读取存储超时')
    expect([...clips.rows.values()][0]).toMatchObject({
      status: VideoClipStatus.PENDING,
      error: '读取存储超时',
    })
    expect(submit).not.toHaveBeenCalled()
    await jobs.generate(generation, assets)
    expect(submit).toHaveBeenCalledTimes(1)
    expect(clips.rows.size).toBe(1)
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

  it('长片重做记录超过上限时仍保留前序各分段的成功版本与当前剪辑选中版本', () => {
    const pinnedEarly = clips.seed({
      generationId: generation.id,
      shotIndex: 0,
      status: VideoClipStatus.SUCCEEDED,
      storageKey: 'early-v1.mp4',
      request: adapter.prepare({
        description: '镜头1旧版',
        durationSec: 2,
        aspectRatio: '9:16',
      }),
    })
    const earlyLatest = clips.seed({
      generationId: generation.id,
      shotIndex: 0,
      status: VideoClipStatus.SUCCEEDED,
      storageKey: 'early-v2.mp4',
      request: adapter.prepare({
        description: '镜头1新版',
        durationSec: 2,
        aspectRatio: '9:16',
      }),
    })
    const secondSlot = clips.seed({
      generationId: generation.id,
      shotIndex: 1,
      status: VideoClipStatus.SUCCEEDED,
      storageKey: 'slot2.mp4',
      request: adapter.prepare({
        description: '镜头2',
        durationSec: 2,
        aspectRatio: '9:16',
      }),
    })
    for (let i = 0; i < 240; i++) {
      clips.seed({
        generationId: generation.id,
        shotIndex: 9,
        status: VideoClipStatus.FAILED,
        storageKey: null,
        request: adapter.prepare({
          description: `尾镜重试-${i}`,
          durationSec: 2,
          aspectRatio: '9:16',
        }),
      })
    }
    const ordered = [...clips.rows.values()].sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    )
    const retained = retainSlotClipRows(ordered, new Set([pinnedEarly.id]), 200)
    const ids = new Set(retained.map(row => row.id))
    expect(ids.has(pinnedEarly.id)).toBe(true)
    expect(ids.has(earlyLatest.id)).toBe(true)
    expect(ids.has(secondSlot.id)).toBe(true)
  })

  it('局部重做保留未重做分段手选的历史版本，并识别从静音升级为有声', async () => {
    generation.shots = [
      { startSec: 0, endSec: 3, visual: '镜头一', caption: '' },
      { startSec: 3, endSec: 6, visual: '镜头二', caption: '' },
    ]
    const v1 = clips.seed({
      generationId: generation.id,
      shotIndex: 0,
      status: VideoClipStatus.SUCCEEDED,
      storageKey: 'shot0-v1.mp4',
      request: adapter.prepare({ description: 'v1', durationSec: 3, aspectRatio: '9:16' }),
    })
    const v2 = clips.seed({
      generationId: generation.id,
      shotIndex: 0,
      status: VideoClipStatus.SUCCEEDED,
      storageKey: 'shot0-v2.mp4',
      request: adapter.prepare({ description: 'v2', durationSec: 3, aspectRatio: '9:16' }),
    })
    const oldShot1 = clips.seed({
      generationId: generation.id,
      shotIndex: 1,
      status: VideoClipStatus.SUCCEEDED,
      storageKey: 'shot1-old.mp4',
      request: adapter.prepare({ description: 's1-old', durationSec: 3, aspectRatio: '9:16' }),
    })
    const newShot1 = clips.seed({
      generationId: generation.id,
      shotIndex: 1,
      status: VideoClipStatus.SUCCEEDED,
      storageKey: 'shot1-audio.mp4',
      request: adapter.prepare({
        description: 's1-audio',
        durationSec: 3,
        aspectRatio: '9:16',
        audio: true,
      }),
    })
    const retained = await service.retainSelectedClipIds(
      generation,
      [
        { clipId: v2.id, shotIndex: 0, hasAudio: false, reused: true },
        { clipId: newShot1.id, shotIndex: 1, hasAudio: true, reused: false },
      ],
      [v1.id, oldShot1.id],
    )
    expect(retained).toEqual({
      clipIds: [v1.id, newShot1.id],
      upgradedFromSilent: true,
    })
  })
})
