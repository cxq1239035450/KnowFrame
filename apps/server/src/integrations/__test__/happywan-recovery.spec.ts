/**
 * @file HappyWan 下载恢复测试
 * @description 验证只查询原任务、不重新付费生成，限制下载来源并隐藏签名 URL；保存节点和生成节点失败必须区分。
 */
import { ComfyUiVideoGenAdapter } from '../video-gen/adapters/comfyui.adapter'

const json = (value: unknown): Response => new Response(JSON.stringify(value))
const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(12)])
const url = 'https://dashscope-a717.oss-accelerate.aliyuncs.com/test.mp4?Signature=secret'
const failedDownload = {
  outputs: { '4': { text: ['original-cloud-task'] } },
  status: {
    completed: false,
    status_str: 'error',
    messages: [['execution_error', { node_id: '3', exception_message: url }]],
  },
}
const queryResult = (videoUrl: string, status = 'SUCCEEDED'): unknown => ({
  query: {
    outputs: { '2': { text: [status] }, '3': { text: [videoUrl] } },
    status: { completed: true, status_str: 'success' },
  },
})

describe('HappyWan 下载恢复', () => {
  const adapter = new ComfyUiVideoGenAdapter({
    baseUrl: 'http://comfy.test',
    requestTimeoutMs: 1000,
    maxVideoBytes: 100,
  })
  const request = adapter.prepare({ description: '阀门', durationSec: 2, aspectRatio: '16:9' })
  afterEach(() => jest.restoreAllMocks())

  it('保存失败但已有云任务时返回 generated，查询并下载原产物', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({ original: failedDownload }))
      .mockResolvedValueOnce(json({ original: failedDownload }))
      .mockResolvedValueOnce(json({ prompt_id: 'query' }))
      .mockResolvedValueOnce(json(queryResult(url)))
      .mockResolvedValueOnce(new Response(mp4))
    expect(await adapter.getStatus(request, 'original')).toEqual({
      status: 'generated',
      providerTaskId: 'original-cloud-task',
    })
    expect(await adapter.getResult(request, 'original')).toEqual(mp4)
    const posts = fetcher.mock.calls.filter(([, init]) => init?.method === 'POST')
    expect(posts).toHaveLength(1)
    const body = String(posts[0]?.[1]?.body)
    expect(body).toContain('HappyWan Preview Query Task')
    expect(body).toContain('original-cloud-task')
    expect(body).not.toContain('Text To Video')
    expect(fetcher.mock.calls[4]?.[1]?.redirect).toBe('error')
  })

  it('生成节点失败不能伪装成可下载结果', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      json({
        original: {
          ...failedDownload,
          status: { ...failedDownload.status, messages: [['execution_error', { node_id: '2' }]] },
        },
      }),
    )
    expect(await adapter.getStatus(request, 'original')).toMatchObject({ status: 'failed' })
  })

  it.each([
    'http://127.0.0.1/test.mp4',
    'https://evil.test/test.mp4',
    'https://dashscope-a717.oss-accelerate.aliyuncs.com.evil.test/test.mp4',
    'https://user:pass@dashscope-a717.oss-accelerate.aliyuncs.com/test.mp4',
  ])('拒绝未授权下载地址 %s', async badUrl => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({ original: failedDownload }))
      .mockResolvedValueOnce(json({ prompt_id: 'query' }))
      .mockResolvedValueOnce(json(queryResult(badUrl)))
    await expect(adapter.getResult(request, 'original')).rejects.toThrow('允许的百炼下载域名')
    expect(fetcher).toHaveBeenCalledTimes(3)
  })

  it('下载连接异常不暴露签名链接', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({ original: failedDownload }))
      .mockResolvedValueOnce(json({ prompt_id: 'query' }))
      .mockResolvedValueOnce(json(queryResult(url)))
      .mockRejectedValueOnce(new Error(url))
    await expect(adapter.getResult(request, 'original')).rejects.toThrow('下载连接失败')
  })

  it('查询结果不是成功时不尝试下载', async () => {
    const fetcher = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({ original: failedDownload }))
      .mockResolvedValueOnce(json({ prompt_id: 'query' }))
      .mockResolvedValueOnce(json(queryResult(url, 'FAILED')))
    await expect(adapter.getResult(request, 'original')).rejects.toThrow('尚无可下载结果')
    expect(fetcher).toHaveBeenCalledTimes(3)
  })
})
