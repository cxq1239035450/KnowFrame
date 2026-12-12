/**
 * @file ComfyUI 结果交接测试
 * @description 验证 v2 不含存储节点、KnowFrame 下载并检查视频、临时链接过期仅查询原任务；不调用真实厂商。
 */
import { ComfyUiVideoGenAdapter } from '../video-gen/adapters/comfyui.adapter'

const json = (value: unknown): Response => new Response(JSON.stringify(value))
const url = 'https://dashscope-a717.oss-accelerate.aliyuncs.com/video.mp4?Signature=test'
const history = {
  original: {
    outputs: { '3': { text: [url] }, '4': { text: ['cloud-task'] } },
    status: { completed: true, status_str: 'success' },
  },
}
const video = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(12)])

describe('ComfyUI v2 结果由 KnowFrame 保存', () => {
  const adapter = new ComfyUiVideoGenAdapter({
    baseUrl: 'http://comfy.test',
    requestTimeoutMs: 1000,
    maxVideoBytes: 100,
  })
  const request = adapter.prepare({ description: '阀门', durationSec: 2, aspectRatio: '16:9' })
  afterEach(() => jest.restoreAllMocks())
  it('工作流仅输出 URL 与 task id，不上传 OSS、不在 ComfyUI 保存视频', async () => {
    const spy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ prompt_id: 'original' }))
    await adapter.submit(request, 'request-key')
    expect(request.workflowVersion).toBe('happywan-t2v-v2')
    const body = String(spy.mock.calls[0]?.[1]?.body)
    expect(body).not.toContain('Preview Video')
    expect(body).not.toContain('oss_')
    expect(JSON.parse(body)).toMatchObject({
      prompt: { '3': { class_type: 'PreviewAny', inputs: { source: ['2', 0] } } },
    })
  })
  it('直接下载受限厂商地址，不访问 ComfyUI /view', async () => {
    const spy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(history))
      .mockResolvedValueOnce(json(history))
      .mockResolvedValueOnce(new Response(video))
    expect(await adapter.getStatus(request, 'original')).toEqual({
      status: 'generated',
      providerTaskId: 'cloud-task',
    })
    expect(await adapter.getResult(request, 'original')).toEqual(video)
    expect(spy.mock.calls.some(([path]) => String(path).includes('/view'))).toBe(false)
  })
  it('签名链接过期只查询原任务，刷新链接后下载', async () => {
    const spy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(history))
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(json({ prompt_id: 'query' }))
      .mockResolvedValueOnce(
        json({
          query: {
            outputs: { '2': { text: ['SUCCEEDED'] }, '3': { text: [url] } },
            status: { completed: true, status_str: 'success' },
          },
        }),
      )
      .mockResolvedValueOnce(new Response(video))
    expect(await adapter.getResult(request, 'original')).toEqual(video)
    const posted = spy.mock.calls.filter(([, init]) => init?.method === 'POST')
    expect(posted).toHaveLength(1)
    expect(String(posted[0]?.[1]?.body)).toContain('Query Task')
    expect(String(posted[0]?.[1]?.body)).not.toContain('Text To Video')
  })
})
