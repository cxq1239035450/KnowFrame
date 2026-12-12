/**
 * @file crawler-hub 采集适配器测试
 * @description 用替身 fetch 验证透传搜索与 scrape 批次的请求参数、结果映射（正文优先、失败退回摘要、截断、跳过空内容）、批次轮询与超时取消，以及各类错误的可重试判定。
 */
import { IntelSourceType } from '@knowframe/shared'
import { CrawlerHubCrawlerAdapter } from '../crawler/adapters/crawler-hub.adapter'
import { IntegrationError } from '../integration.error'

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const createAdapter = (
  overrides: Partial<ConstructorParameters<typeof CrawlerHubCrawlerAdapter>[0]> = {},
) =>
  new CrawlerHubCrawlerAdapter({
    baseUrl: 'http://hub.local:8800/',
    apiKey: 'hub-test-key',
    timeoutMs: 120_000,
    maxContentChars: 50,
    ...overrides,
  })

const request = { keywords: ['智能手表'], sourceType: IntelSourceType.COMPETITOR, limit: 2 }

const searchHits = {
  success: true,
  data: {
    web: [
      {
        url: 'https://news.example.com/a',
        title: '搜索标题 A',
        description: '摘要 A',
        metadata: { ogSiteName: '示例新闻' },
      },
      { url: 'https://blog.example.org/b', title: '搜索标题 B', description: '摘要 B' },
      { url: 'https://empty.example.net/c' },
    ],
  },
}

const doneBatch = {
  batch_id: 'batch-1',
  done: true,
  tasks: [
    {
      url: 'https://news.example.com/a',
      status: 'succeeded',
      result: {
        url: 'https://news.example.com/a',
        title: '正文标题 A',
        markdown: `# 正文\n${'内容'.repeat(100)}`,
        metadata: { publishedTime: '2026-11-30T08:00:00+08:00' },
      },
    },
    { url: 'https://blog.example.org/b', status: 'failed', error: 'blocked' },
    { url: 'https://empty.example.net/c', status: 'failed', error: 'blocked' },
  ],
}

async function captureError(promise: Promise<unknown>): Promise<IntegrationError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  )
  if (!(error instanceof IntegrationError))
    throw new Error(`期望 IntegrationError，实际为 ${String(error)}`)
  return error
}

describe('CrawlerHubCrawlerAdapter', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>

  beforeEach(() => {
    fetchMock = jest.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    fetchMock.mockRestore()
  })

  it('先透传搜索再提交 scrape 批次，请求带鉴权与调用方标识', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(searchHits))
      .mockResolvedValueOnce(jsonResponse(doneBatch))

    await createAdapter().search(request)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [searchUrl, searchInit] = fetchMock.mock.calls[0]!
    expect(searchUrl).toBe('http://hub.local:8800/api/raw/firecrawl/v2/search')
    expect(searchInit?.method).toBe('POST')
    expect(searchInit?.headers).toMatchObject({
      'X-API-Key': 'hub-test-key',
      'X-Client-Name': 'knowframe',
    })
    expect(JSON.parse(String(searchInit?.body))).toEqual({
      query: '智能手表 竞品 评测',
      limit: 2,
      sources: ['web'],
    })

    const [taskUrl, taskInit] = fetchMock.mock.calls[1]!
    expect(taskUrl).toBe('http://hub.local:8800/api/firecrawl/tasks')
    expect(JSON.parse(String(taskInit?.body))).toMatchObject({
      mode: 'scrape',
      urls: [
        'https://news.example.com/a',
        'https://blog.example.org/b',
        'https://empty.example.net/c',
      ],
      client: 'knowframe',
      wait: 60,
    })
  })

  it('正文优先，抓取失败退回搜索摘要，截断并跳过没有内容的结果', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(searchHits))
      .mockResolvedValueOnce(jsonResponse(doneBatch))

    const docs = await createAdapter().search(request)

    expect(docs).toHaveLength(2)
    expect(docs[0]).toMatchObject({
      url: 'https://news.example.com/a',
      sourceName: '示例新闻',
      title: '正文标题 A',
      publishedAt: '2026-11-30T00:00:00.000Z',
    })
    expect(docs[0]!.rawContent).toHaveLength(50)
    expect(docs[1]).toEqual({
      url: 'https://blog.example.org/b',
      sourceName: 'blog.example.org',
      title: '搜索标题 B',
      rawContent: '摘要 B',
      publishedAt: null,
    })
  })

  it('搜索无结果时不提交抓取任务', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ success: true, data: {} })))
    const docs = await createAdapter().search({ ...request, keywords: ['手表', '耳机'] })
    expect(docs).toEqual([])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls.every(([url]) => String(url).endsWith('/v2/search'))).toBe(true)
  })

  it('批次未完成时轮询批次结果', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(searchHits))
      .mockResolvedValueOnce(jsonResponse({ ...doneBatch, done: false, tasks: [] }))
      .mockResolvedValueOnce(jsonResponse(doneBatch))

    const docs = await createAdapter().search(request)

    expect(docs).toHaveLength(2)
    const [pollUrl, pollInit] = fetchMock.mock.calls[2]!
    expect(String(pollUrl)).toMatch(
      /^http:\/\/hub\.local:8800\/api\/batches\/batch-1\?include_results=true&wait=\d+$/,
    )
    expect(pollInit?.method).toBe('GET')
  })

  it('到达超时仍未完成时取消批次，只用已完成的结果', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(searchHits))
      .mockResolvedValueOnce(
        jsonResponse({
          batch_id: 'batch-1',
          done: false,
          tasks: [doneBatch.tasks[0], { url: 'https://blog.example.org/b', status: 'running' }],
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ cancelled: 1 }))

    // 超时小于同步等待预留时间，首次提交即 wait=0，随后直接取消
    const docs = await createAdapter({ timeoutMs: 5_000 }).search(request)

    expect(JSON.parse(String(fetchMock.mock.calls[1]![1]?.body)).wait).toBe(0)
    const [cancelUrl, cancelInit] = fetchMock.mock.calls[2]!
    expect(cancelUrl).toBe('http://hub.local:8800/api/batches/batch-1')
    expect(cancelInit?.method).toBe('DELETE')
    expect(docs.map(doc => doc.rawContent.startsWith('# 正文'))).toEqual([true, false])
  })

  it('取消批次失败不影响已拿到的结果', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(searchHits))
      .mockResolvedValueOnce(jsonResponse({ ...doneBatch, done: false }))
      .mockRejectedValueOnce(new TypeError('fetch failed'))

    const docs = await createAdapter({ timeoutMs: 5_000 }).search(request)
    expect(docs).toHaveLength(2)
  })

  it.each([
    [500, true],
    [429, true],
    [401, false],
    [400, false],
  ])('HTTP %i 转为 IntegrationError，可重试=%s', async (status, retryable) => {
    fetchMock.mockResolvedValue(jsonResponse({ detail: 'boom' }, status))
    const error = await captureError(createAdapter().search(request))
    expect(error.capability).toBe('crawler')
    expect(error.retryable).toBe(retryable)
    expect(error.message).toContain(String(status))
    expect(error.message).not.toContain('hub-test-key')
  })

  it('网络错误与超时可重试', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    expect((await captureError(createAdapter().search(request))).retryable).toBe(true)

    fetchMock.mockRejectedValueOnce(
      new DOMException('The operation was aborted due to timeout', 'TimeoutError'),
    )
    const timeout = await captureError(createAdapter().search(request))
    expect(timeout.retryable).toBe(true)
    expect(timeout.message).toContain('超时')
  })

  it('搜索失败与返回格式不符不可重试', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ success: false, error: 'Invalid query' }))
    const failed = await captureError(createAdapter().search(request))
    expect(failed.retryable).toBe(false)
    expect(failed.message).toContain('Invalid query')

    fetchMock.mockResolvedValueOnce(
      jsonResponse({ success: true, data: { web: [{ url: 'not-a-url' }] } }),
    )
    expect((await captureError(createAdapter().search(request))).retryable).toBe(false)

    fetchMock
      .mockResolvedValueOnce(jsonResponse(searchHits))
      .mockResolvedValueOnce(jsonResponse({ done: true }))
    expect((await captureError(createAdapter().search(request))).retryable).toBe(false)
  })
})
