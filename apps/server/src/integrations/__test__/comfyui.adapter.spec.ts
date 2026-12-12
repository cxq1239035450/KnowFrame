/**
 * @file ComfyUI 适配器测试
 * @description 验证画质与模型快照、原生声音开关（静音不写入快照、哈希与旧快照一致，有声时三类节点传 audio=true）、真实 HTTP 形状的提交、队列核对、节点输出下载、响应校验和错误分类，以及图生视频的首帧哈希校验、上传、LoadImage 工作流与上传失败的素材错误分类，参考图生视频的多图按序上传、动态 image_01… 输入与快照一致性；离线执行且不消耗积分。
 */
import { createHash } from 'crypto'
import { ComfyUiVideoGenAdapter } from '../video-gen/adapters/comfyui.adapter'
import {
  buildHappyWanWorkflow,
  comfyImageFileName,
  HAPPY_WAN_I2V_VERSION,
  HAPPY_WAN_R2V_VERSION,
  hasRemoteResult,
} from '../video-gen/happywan-workflow'
import { VideoGenAssetError, VideoGenSubmissionRejectedError } from '../video-gen/video-gen.error'
import { IntegrationError } from '../integration.error'

const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), { status })
const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(12)])
const success = {
  outputs: {
    '3': { images: [{ filename: 'shot.mp4', subfolder: 'video', type: 'output' }] },
    '4': { text: ['vendor-id'] },
  },
  status: { completed: true, status_str: 'success' },
}

describe('ComfyUiVideoGenAdapter', () => {
  const adapter = new ComfyUiVideoGenAdapter({
    baseUrl: 'http://comfy.test:8188/',
    requestTimeoutMs: 1000,
    maxVideoBytes: 100,
  })
  const currentRequest = adapter.prepare({
    description: '水杯',
    durationSec: 2,
    aspectRatio: '9:16',
  })
  const request = { ...currentRequest, workflowVersion: 'happywan-t2v-v1' }
  afterEach(() => jest.restoreAllMocks())

  it('480P 写入快照，恢复时不随当前分辨率配置改变', async () => {
    const lowRes = new ComfyUiVideoGenAdapter({
      baseUrl: 'http://comfy.test:8188',
      requestTimeoutMs: 1000,
      maxVideoBytes: 100,
      resolution: '480P',
    })
    const snapshot = lowRes.prepare({ description: '水杯', durationSec: 2, aspectRatio: '16:9' })
    expect(snapshot.resolution).toBe('480P')
    expect(lowRes.defaults).toEqual({ resolution: '480P', model: 'happywan' })
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => json({ prompt_id: 'p480' }))
    await adapter.submit(snapshot, 'key480')
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({
      prompt: { '2': { inputs: { resolution: '480P', duration: 2, audio: false } } },
    })
    const { resolution: _resolution, ...legacy } = request
    await lowRes.submit(legacy, 'legacy')
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).toMatchObject({
      prompt: { '2': { inputs: { resolution: '720P' } } },
    })
  })

  it('按任务选择的画质与模型写入快照并提交；默认模型不写入快照以复用旧素材', async () => {
    const prime = adapter.prepare({
      description: '水杯',
      durationSec: 2,
      aspectRatio: '9:16',
      resolution: '1080P',
      model: 'happywan-prime',
    })
    expect(prime).toMatchObject({ resolution: '1080P', model: 'happywan-prime' })
    const basic = adapter.prepare({
      description: '水杯',
      durationSec: 2,
      aspectRatio: '9:16',
      model: 'happywan',
    })
    expect(basic).toEqual(currentRequest)
    expect(basic).not.toHaveProperty('model')
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => json({ prompt_id: 'p' }))
    await adapter.submit(prime, 'prime')
    await adapter.submit(basic, 'basic')
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({
      prompt: { '2': { inputs: { resolution: '1080P', model: 'happywan-prime' } } },
    })
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).toMatchObject({
      prompt: { '2': { inputs: { resolution: '720P', model: 'happywan' } } },
    })
    expect(() => adapter.prepare({ ...basic, model: 'wan' as never })).toThrow()
  })
  it('静音（audio 缺省或 false）不写入快照，序列化结果与旧快照逐字一致，已有素材的 inputHash 不变', () => {
    const legacy =
      '{"description":"水杯","durationSec":2,"aspectRatio":"9:16","resolution":"720P",' +
      '"provider":"comfyui","endpoint":"http://comfy.test:8188","workflowVersion":"happywan-t2v-v2"}'
    expect(JSON.stringify(currentRequest)).toBe(legacy)
    const silent = adapter.prepare({
      description: '水杯',
      durationSec: 2,
      aspectRatio: '9:16',
      audio: false,
    })
    expect(silent).not.toHaveProperty('audio')
    expect(JSON.stringify(silent)).toBe(legacy)
    expect(buildHappyWanWorkflow(silent)['2']).toMatchObject({ inputs: { audio: false } })
  })

  it('开启声音时快照记录 audio=true（得到新的 inputHash），三类生成节点都传 audio=true', async () => {
    const base = { description: '水杯', durationSec: 2, aspectRatio: '9:16' as const }
    const audible = adapter.prepare({ ...base, audio: true })
    expect(audible).toMatchObject({ audio: true })
    expect(JSON.stringify(audible)).not.toBe(JSON.stringify(currentRequest))
    const fetcher = jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ prompt_id: 'pa' }))
    await adapter.submit(audible, 'audio-key')
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({
      prompt: { '2': { class_type: 'HappyWan Preview Text To Video', inputs: { audio: true } } },
    })
    const image = { key: 'a.png', sha256: 'a'.repeat(64), extension: 'png' as const }
    const i2v = adapter.prepare({ ...base, audio: true, firstFrame: image })
    expect(buildHappyWanWorkflow(i2v, { firstFrame: 'f.png' })['2']).toMatchObject({
      class_type: 'HappyWan Preview Frame To Video',
      inputs: { audio: true },
    })
    const r2v = adapter.prepare({ ...base, audio: true, references: [image] })
    expect(buildHappyWanWorkflow(r2v, { references: ['r.png'] })['2']).toMatchObject({
      class_type: 'HappyWan Preview Reference To Video',
      inputs: { audio: true },
    })
  })

  it('仅提交一次固定工作流，并传关联标识', async () => {
    const fetcher = jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ prompt_id: 'p1' }))
    expect(await adapter.submit(request, 'key')).toBe('p1')
    const body = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)) as Record<string, unknown>
    expect(body).toMatchObject({
      client_id: 'key',
      extra_data: { knowframe_request_id: 'key' },
      prompt: {
        '2': {
          class_type: 'HappyWan Preview Text To Video',
          inputs: { resolution: '720P', audio: false, duration: 2 },
        },
      },
    })
  })

  it('提交网络超时不自动重试', async () => {
    const fetcher = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('timeout'))
    await expect(adapter.submit(request, 'key')).rejects.toBeInstanceOf(IntegrationError)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('400 代表明确拒绝入队，其余不明错误不能当作未执行', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ error: 'invalid' }, 400))
    await expect(adapter.submit(request, 'key')).rejects.toBeInstanceOf(
      VideoGenSubmissionRejectedError,
    )
  })

  it('从队列关联标识恢复丢失的 prompt id', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      json({
        queue_running: [[0, 'p1', {}, { knowframe_request_id: 'key' }, []]],
        queue_pending: [],
      }),
    )
    expect(await adapter.findSubmission(request, 'key')).toBe('p1')
  })

  it('队列为空时从最近历史核对，查不到返回 null', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({ queue_running: [], queue_pending: [] }))
      .mockResolvedValueOnce(
        json({ p1: { ...success, prompt: [0, 'p1', {}, { knowframe_request_id: 'key' }, []] } }),
      )
    expect(await adapter.findSubmission(request, 'key')).toBe('p1')
    fetcher
      .mockResolvedValueOnce(json({ queue_running: [], queue_pending: [] }))
      .mockResolvedValueOnce(json({}))
    expect(await adapter.findSubmission(request, 'key')).toBeNull()
  })

  it('指定保存节点返回 MP4 文件并记录厂商 task id', async () => {
    const fetcher = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json({ p1: success }))
    expect(await adapter.getStatus(request, 'p1')).toEqual({
      status: 'generated',
      providerTaskId: 'vendor-id',
    })
    fetcher.mockResolvedValueOnce(json({ p1: success })).mockResolvedValueOnce(new Response(mp4))
    expect(await adapter.getResult(request, 'p1')).toEqual(mp4)
    expect(fetcher.mock.calls[2]?.[0]).toBe(
      'http://comfy.test:8188/view?filename=shot.mp4&subfolder=video&type=output',
    )
  })

  it('历史空且不在队列是未知，不是可重新提交的失败', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({}))
      .mockResolvedValueOnce(json({ queue_running: [], queue_pending: [] }))
    expect(await adapter.getStatus(request, 'p1')).toMatchObject({ status: 'unknown' })
  })

  it('不泄露执行错误中的凭据和堆栈', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      json({
        p1: {
          outputs: {},
          status: {
            completed: false,
            status_str: 'error',
            messages: [['execution_error', { exception_message: 'secret-token' }]],
          },
        },
      }),
    )
    const state = await adapter.getStatus(request, 'p1')
    expect(state.status).toBe('failed')
    expect(JSON.stringify(state)).not.toContain('secret-token')
  })

  it('拒绝错误历史格式和不同实例快照', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ p1: { outputs: 'bad' } }))
    await expect(adapter.getStatus(request, 'p1')).rejects.toThrow('响应格式')
    await expect(adapter.submit({ ...request, endpoint: 'http://another' }, 'key')).rejects.toThrow(
      '快照',
    )
  })

  it('拒绝伪装成视频的 HTML 和超限文件', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({ p1: success }))
      .mockResolvedValueOnce(new Response('<html>not video</html>'))
    await expect(adapter.getResult(request, 'p1')).rejects.toThrow('MP4')
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(json({ p1: success }))
      .mockResolvedValueOnce(new Response(Buffer.alloc(101)))
    await expect(adapter.getResult(request, 'p1')).rejects.toThrow('体积上限')
  })
})

describe('ComfyUiVideoGenAdapter 图生视频', () => {
  const adapter = new ComfyUiVideoGenAdapter({
    baseUrl: 'http://comfy.test:8188',
    requestTimeoutMs: 1000,
    maxVideoBytes: 100,
  })
  const frameBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
  const firstFrame = {
    key: 'video-studio/generations/g/views/front.png',
    sha256: createHash('sha256').update(frameBytes).digest('hex'),
    extension: 'png' as const,
  }
  const i2v = adapter.prepare({
    description: '水杯',
    durationSec: 3,
    aspectRatio: '9:16',
    firstFrame,
  })
  afterEach(() => jest.restoreAllMocks())

  it('带首帧时使用 i2v 工作流版本并把首帧位置与哈希写入快照', () => {
    expect(i2v).toMatchObject({ workflowVersion: HAPPY_WAN_I2V_VERSION, firstFrame })
    expect(
      adapter.prepare({ description: '水杯', durationSec: 3, aspectRatio: '9:16' }).workflowVersion,
    ).toBe('happywan-t2v-v2')
  })

  it('先上传首帧（按哈希命名、覆盖写入 input 目录），再提交 LoadImage + Frame To Video 工作流', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({ name: comfyImageFileName(firstFrame), subfolder: 'kf' }))
      .mockResolvedValueOnce(json({ prompt_id: 'p-i2v' }))

    expect(await adapter.submit(i2v, 'key', { firstFrame: frameBytes })).toBe('p-i2v')

    expect(fetcher.mock.calls.map(call => String(call[0]))).toEqual([
      'http://comfy.test:8188/upload/image',
      'http://comfy.test:8188/prompt',
    ])
    const form = fetcher.mock.calls[0]?.[1]?.body as FormData
    expect(form.get('type')).toBe('input')
    expect(form.get('overwrite')).toBe('true')
    const image = form.get('image') as File
    expect(image.name).toBe(`knowframe-${firstFrame.sha256.slice(0, 32)}.png`)
    expect(image.type).toBe('image/png')
    expect(Buffer.from(await image.arrayBuffer())).toEqual(frameBytes)

    const body = JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body)) as {
      prompt: Record<string, { class_type: string; inputs: Record<string, unknown> }>
    }
    expect(body.prompt['2']).toMatchObject({
      class_type: 'HappyWan Preview Frame To Video',
      inputs: { first_frame: ['5', 0], duration: 3, prompt: '水杯' },
    })
    expect(body.prompt['5']).toEqual({
      class_type: 'LoadImage',
      inputs: { image: `kf/${comfyImageFileName(firstFrame)}` },
    })
    expect(body.prompt['3']).toEqual({ class_type: 'PreviewAny', inputs: { source: ['2', 0] } })
  })

  it('首帧缺失或哈希与快照不一致时不上传、不提交，返回不可重试的素材错误', async () => {
    const fetcher = jest.spyOn(globalThis, 'fetch')
    for (const assets of [undefined, {}, { firstFrame: Buffer.from('other') }]) {
      const error = await adapter.submit(i2v, 'key', assets).catch((e: unknown) => e)
      expect(error).toBeInstanceOf(VideoGenAssetError)
      expect((error as VideoGenAssetError).retryable).toBe(false)
    }
    expect(fetcher).not.toHaveBeenCalled()
  })

  it.each([
    ['服务端 500', true, () => Promise.resolve(json({}, 500))],
    ['网络错误', true, () => Promise.reject(new Error('ECONNRESET'))],
    ['客户端 400', false, () => Promise.resolve(json({}, 400))],
    ['响应格式不符', false, () => Promise.resolve(json({ ok: true }))],
  ])(
    '上传首帧失败（%s）时返回素材错误，可重试=%s，且不提交工作流',
    async (_name, retryable, reply) => {
      const fetcher = jest.spyOn(globalThis, 'fetch').mockImplementation(reply)
      const error = await adapter
        .submit(i2v, 'key', { firstFrame: frameBytes })
        .catch((e: unknown) => e)
      expect(error).toBeInstanceOf(VideoGenAssetError)
      expect((error as VideoGenAssetError).retryable).toBe(retryable)
      expect(fetcher).toHaveBeenCalledTimes(1)
    },
  )

  it('工作流版本与首帧必须一致，否则视为快照不符', async () => {
    const fetcher = jest.spyOn(globalThis, 'fetch')
    const { firstFrame: _frame, ...withoutFrame } = i2v
    await expect(adapter.submit(withoutFrame, 'key')).rejects.toThrow('快照')
    await expect(
      adapter.submit({ ...i2v, workflowVersion: 'happywan-t2v-v2' }, 'key', {
        firstFrame: frameBytes,
      }),
    ).rejects.toThrow('快照')
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('图生视频结果为云端链接文本，有链接即视为已生成', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      json({
        p1: {
          outputs: { '3': { text: ['https://cdn.example.com/a.mp4'] }, '4': { text: ['task-1'] } },
          status: { completed: true, status_str: 'success' },
        },
      }),
    )
    expect(await adapter.getStatus(i2v, 'p1')).toEqual({
      status: 'generated',
      providerTaskId: 'task-1',
    })
  })

  it('构建 i2v 工作流时缺少首帧文件名直接报错', () => {
    expect(() => buildHappyWanWorkflow(i2v)).toThrow('缺少首帧图片')
    expect(hasRemoteResult(HAPPY_WAN_I2V_VERSION)).toBe(true)
    expect(hasRemoteResult('happywan-t2v-v1')).toBe(false)
  })
})

describe('ComfyUiVideoGenAdapter 参考图生视频', () => {
  const adapter = new ComfyUiVideoGenAdapter({
    baseUrl: 'http://comfy.test:8188',
    requestTimeoutMs: 1000,
    maxVideoBytes: 100,
  })
  const imageA = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7])
  const imageB = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 8])
  const ref = (bytes: Buffer, extension: 'png' | 'jpg', key: string) => ({
    key,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    extension,
  })
  const references = [
    ref(imageA, 'png', 'video-studio/generations/g/views/sheet.png'),
    ref(imageB, 'jpg', 'video-studio/references/g/r1.jpg'),
  ]
  const r2v = adapter.prepare({
    description: '图1 是产品，图2 是场景',
    durationSec: 5,
    aspectRatio: '9:16',
    references,
  })
  afterEach(() => jest.restoreAllMocks())

  it('带参考图时使用 r2v 工作流版本并把参考图位置与哈希按顺序写入快照', () => {
    expect(r2v).toMatchObject({ workflowVersion: HAPPY_WAN_R2V_VERSION, references })
    expect(hasRemoteResult(HAPPY_WAN_R2V_VERSION)).toBe(true)
  })

  it('首帧与参考图互斥，参考图为空时不合法', () => {
    expect(() =>
      adapter.prepare({
        description: '水杯',
        durationSec: 3,
        aspectRatio: '9:16',
        firstFrame: references[0],
        references,
      }),
    ).toThrow()
    expect(() =>
      adapter.prepare({ description: '水杯', durationSec: 3, aspectRatio: '9:16', references: [] }),
    ).toThrow()
  })

  it('按顺序上传全部参考图后提交 LoadImage(10,11…) + Reference To Video 工作流', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({ name: comfyImageFileName(references[0]!), subfolder: 'kf' }))
      .mockResolvedValueOnce(json({ name: comfyImageFileName(references[1]!) }))
      .mockResolvedValueOnce(json({ prompt_id: 'p-r2v' }))

    expect(await adapter.submit(r2v, 'key', { references: [imageA, imageB] })).toBe('p-r2v')

    expect(fetcher.mock.calls.map(call => String(call[0]))).toEqual([
      'http://comfy.test:8188/upload/image',
      'http://comfy.test:8188/upload/image',
      'http://comfy.test:8188/prompt',
    ])
    const second = (fetcher.mock.calls[1]?.[1]?.body as FormData).get('image') as File
    expect(second.type).toBe('image/jpeg')
    expect(Buffer.from(await second.arrayBuffer())).toEqual(imageB)
    const body = JSON.parse(String(fetcher.mock.calls[2]?.[1]?.body)) as {
      prompt: Record<string, { class_type: string; inputs: Record<string, unknown> }>
    }
    expect(body.prompt['2']).toMatchObject({
      class_type: 'HappyWan Preview Reference To Video',
      inputs: {
        prompt: '图1 是产品，图2 是场景',
        duration: 5,
        reference_task_type: 'reference',
        image_01: ['10', 0],
        image_02: ['11', 0],
      },
    })
    expect(body.prompt['10']).toEqual({
      class_type: 'LoadImage',
      inputs: { image: `kf/${comfyImageFileName(references[0]!)}` },
    })
    expect(body.prompt['11']).toEqual({
      class_type: 'LoadImage',
      inputs: { image: comfyImageFileName(references[1]!) },
    })
    expect(body.prompt['5']).toBeUndefined()
  })

  it('参考图缺失、数量不符或哈希不一致时不上传、不提交，返回不可重试的素材错误', async () => {
    const fetcher = jest.spyOn(globalThis, 'fetch')
    for (const assets of [
      undefined,
      { references: [imageA] },
      { references: [imageB, imageA] },
      { firstFrame: imageA },
    ]) {
      const error = await adapter.submit(r2v, 'key', assets).catch((e: unknown) => e)
      expect(error).toBeInstanceOf(VideoGenAssetError)
      expect((error as VideoGenAssetError).retryable).toBe(false)
    }
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('工作流版本与参考图必须一致，否则视为快照不符', async () => {
    const fetcher = jest.spyOn(globalThis, 'fetch')
    const { references: _refs, ...withoutRefs } = r2v
    await expect(adapter.submit(withoutRefs, 'key')).rejects.toThrow('快照')
    await expect(
      adapter.submit({ ...r2v, workflowVersion: 'happywan-t2v-v2' }, 'key', {
        references: [imageA, imageB],
      }),
    ).rejects.toThrow('快照')
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('构建 r2v 工作流时缺少参考图文件名直接报错', () => {
    expect(() => buildHappyWanWorkflow(r2v)).toThrow('缺少参考图')
    expect(() => buildHappyWanWorkflow(r2v, { references: [] })).toThrow('缺少参考图')
  })
})
