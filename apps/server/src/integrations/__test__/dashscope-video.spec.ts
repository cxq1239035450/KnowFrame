/**
 * @file 百炼视频直连测试
 * @description 离线校验配置、素材顺序、付费提交边界、恢复路由、查单网络错误原因与受限下载（独立超时），不访问真实厂商。
 */
import { createHash } from 'node:crypto'
import { ConfigService } from '@nestjs/config'
import { VideoClipStatus } from '@knowframe/shared'
import { validateEnv, type Env } from '@configs/env.config'
import { createVideoGenerator } from '../video-gen/video-gen.module'
import { VideoGenAssetError, VideoGenSubmissionRejectedError } from '../video-gen/video-gen.error'

const endpoint = 'https://test.cn-beijing.maas.aliyuncs.com'
const base = {
  DB_USERNAME: 'test',
  DB_PASSWORD: 'test',
  DB_DATABASE: 'test',
  STORAGE_PROVIDER: 'local',
}
const direct = {
  ...base,
  VIDEO_GEN_PROVIDER: 'dashscope',
  DASHSCOPE_API_KEY: 'test-credential',
  DASHSCOPE_VIDEO_ENDPOINT: endpoint,
  COMFYUI_API_URL: 'http://localhost:8188',
}
const generator = (raw: Record<string, unknown>) =>
  createVideoGenerator(new ConfigService<Env, true>(validateEnv(raw)))
const input = { description: '雪坡', durationSec: 6, aspectRatio: '9:16' } as const
const ref = (key: string) => ({
  key,
  sha256: createHash('sha256').update(key).digest('hex'),
  extension: 'jpg' as const,
})
const api = generator(direct)
const request = api.prepare(input)
const result = (task_status: string, video_url?: string) =>
  Response.json({ output: { task_status, task_id: 't1', video_url } })
afterEach(() => jest.restoreAllMocks())

it('未配置禁用，拒绝模拟生成、不可信地址、缺少密钥及临时存储', () => {
  expect(() => generator(base).prepare(input)).toThrow('尚未配置')
  for (const override of [
    { VIDEO_GEN_PROVIDER: 'mock' },
    { DASHSCOPE_API_KEY: '' },
    { DASHSCOPE_VIDEO_ENDPOINT: 'https://invalid.test' },
    { STORAGE_PROVIDER: 'mock' },
  ])
    expect(() => generator({ ...direct, ...override })).toThrow()
})
it('异步提交文生视频，按原任务号查询并下载 MP4，不向下载地址发送凭据', async () => {
  const mp4 = Buffer.from('0000ftypisom')
  const url = 'https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/out.mp4'
  const http = jest
    .spyOn(global, 'fetch')
    .mockResolvedValueOnce(result('PENDING'))
    .mockResolvedValueOnce(result('RUNNING'))
    .mockResolvedValueOnce(result('SUCCEEDED', url))
    .mockResolvedValueOnce(result('SUCCEEDED', url))
    .mockResolvedValueOnce(new Response(mp4))
  expect(JSON.stringify(request)).not.toContain('test-credential')
  expect(await api.submit(request, 'local')).toBe('t1')
  expect(http).toHaveBeenCalledWith(
    endpoint + '/api/v1/services/aigc/video-generation/video-synthesis',
    expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({
        'X-DashScope-Async': 'enable',
        Authorization: 'Bearer test-credential',
      }),
      body: JSON.stringify({
        model: 'happywan',
        input: { prompt: '雪坡' },
        parameters: {
          resolution: '720P',
          ratio: '9:16',
          duration: 6,
          audio: false,
          reference_task_type: 'auto',
        },
      }),
    }),
  )
  expect((await api.getStatus(request, 't1')).status).toBe(VideoClipStatus.RUNNING)
  expect((await api.getStatus(request, 't1')).status).toBe(VideoClipStatus.GENERATED)
  expect(await api.getResult(request, 't1')).toEqual(mp4)
  expect(http.mock.calls[4]?.[1]?.headers).toBeUndefined()
})
it('按顺序验证图片并区分首帧与多图', async () => {
  const http = jest
    .spyOn(global, 'fetch')
    .mockResolvedValueOnce(result('PENDING'))
    .mockResolvedValueOnce(result('PENDING'))
  const refs = api.prepare({
    ...input,
    references: [ref('a'), ref('b')],
    audio: true,
    model: 'happywan-prime',
  })
  await expect(
    api.submit(refs, 'k', { references: [Buffer.from('b'), Buffer.from('a')] }),
  ).rejects.toThrow(VideoGenAssetError)
  expect(http).not.toHaveBeenCalled()
  await api.submit(refs, 'k', { references: [Buffer.from('a'), Buffer.from('b')] })
  expect(http.mock.calls[0]?.[1]?.body).toEqual(
    expect.stringMatching(
      /happywan-prime.*reference_image.*YQ==.*reference_image.*Yg==.*"audio":true.*"reference"/,
    ),
  )
  await api.submit(api.prepare({ ...input, firstFrame: ref('a') }), 'k', {
    firstFrame: Buffer.from('a'),
  })
  expect(http.mock.calls[1]?.[1]?.body).toContain('first_frame')
})
it('超时后无法反查，不重提，明确拒绝单独处理', async () => {
  const http = jest
    .spyOn(global, 'fetch')
    .mockRejectedValueOnce(new Error('timeout'))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
  await expect(api.submit(request, 'key')).rejects.toMatchObject({ retryable: false })
  expect(await api.findSubmission(request, 'key')).toBeNull()
  expect(http).toHaveBeenCalledTimes(1)
  await expect(api.submit(request, 'other')).rejects.toThrow(VideoGenSubmissionRejectedError)
})
it('切换后只查询原通道，不把历史任务提交到新通道', async () => {
  const old = generator({ ...direct, VIDEO_GEN_PROVIDER: 'comfyui' }).prepare(input)
  const http = jest
    .spyOn(global, 'fetch')
    .mockResolvedValueOnce(Response.json({ queue_running: [], queue_pending: [] }))
    .mockResolvedValueOnce(Response.json({}))
  await expect(api.submit(old, 'old')).rejects.toThrow('通道已切换')
  expect(await api.findSubmission(old, 'old')).toBeNull()
  expect(http.mock.calls[0]?.[0]).toBe('http://localhost:8188/queue')
})
it('查单网络错误可重试并带出底层原因，下载使用独立超时', async () => {
  const reset = Object.assign(new TypeError('fetch failed'), {
    cause: Object.assign(new Error('socket'), { code: 'ECONNRESET' }),
  })
  const url = 'https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/out.mp4'
  const timeout = jest.spyOn(AbortSignal, 'timeout')
  jest
    .spyOn(global, 'fetch')
    .mockRejectedValueOnce(reset)
    .mockResolvedValueOnce(result('SUCCEEDED', url))
    .mockResolvedValueOnce(new Response(Buffer.from('0000ftypisom')))
  const slow = generator({ ...direct, DASHSCOPE_VIDEO_DOWNLOAD_TIMEOUT_MS: '900000' })
  await expect(slow.getStatus(request, 't1')).rejects.toMatchObject({
    retryable: true,
    message: expect.stringContaining('连接被对方重置（ECONNRESET）'),
  })
  await slow.getResult(request, 't1')
  expect(timeout.mock.calls.map(([ms]) => ms)).toEqual([120000, 120000, 900000])
})
it('限流后仅重查，拒绝非百炼下载地址', async () => {
  const http = jest
    .spyOn(global, 'fetch')
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(result('SUCCEEDED', 'https://invalid.test/a.mp4'))
  await expect(api.getStatus(request, 't1')).rejects.toMatchObject({ retryable: true })
  await expect(api.getResult(request, 't1')).rejects.toThrow('域名')
  expect(http).toHaveBeenCalledTimes(2)
})
