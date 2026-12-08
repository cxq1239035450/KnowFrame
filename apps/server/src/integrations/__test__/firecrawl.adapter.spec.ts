/**
 * @file Firecrawl 采集适配器测试
 * @description 用替身 fetch 验证请求参数、结果映射（标题、来源、发布时间、截断、跳过空正文）以及各类错误的可重试判定。
 */
import { IntelSourceType } from '@knowframe/shared'
import { FirecrawlCrawlerAdapter } from '../crawler/adapters/firecrawl.adapter'
import { IntegrationError } from '../integration.error'

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const createAdapter = (
  overrides: Partial<ConstructorParameters<typeof FirecrawlCrawlerAdapter>[0]> = {},
) =>
  new FirecrawlCrawlerAdapter({
    apiUrl: 'http://firecrawl.local:3002/',
    timeoutMs: 1_000,
    maxContentChars: 50,
    ...overrides,
  })

const request = { keywords: ['智能手表'], sourceType: IntelSourceType.COMPETITOR, limit: 2 }

async function captureError(promise: Promise<unknown>): Promise<IntegrationError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  )
  if (!(error instanceof IntegrationError))
    throw new Error(`期望 IntegrationError，实际为 ${String(error)}`)
  return error
}

describe('FirecrawlCrawlerAdapter', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>

  beforeEach(() => {
    fetchMock = jest.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    fetchMock.mockRestore()
  })

  it('按关键词 + 来源类型后缀调用 v2 search，并带上鉴权头', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ success: true, data: {} })))
    await createAdapter({ apiKey: 'fc-test' }).search({ ...request, keywords: ['手表', '耳机'] })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('http://firecrawl.local:3002/v2/search')
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer fc-test' })
    expect(JSON.parse(String(init?.body))).toEqual({
      query: '手表 竞品 评测',
      limit: 2,
      sources: ['web'],
      scrapeOptions: { formats: ['markdown'], onlyMainContent: true },
    })
    expect(JSON.parse(String(fetchMock.mock.calls[1]![1]?.body)).query).toBe('耳机 竞品 评测')
  })

  it('未配置 API Key 时不发送鉴权头', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: {} }))
    await createAdapter().search(request)
    expect(fetchMock.mock.calls[0]![1]?.headers).not.toHaveProperty('Authorization')
  })

  it('把搜索结果映射为 CrawledDocument，正文截断并跳过无内容结果', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        success: true,
        data: {
          web: [
            {
              url: 'https://news.example.com/a',
              title: '手表评测',
              markdown: `# 手表评测\n${'正文'.repeat(100)}`,
              metadata: { ogSiteName: '示例新闻', publishedTime: '2026-11-30T08:00:00+08:00' },
            },
            {
              url: 'https://blog.example.org/b',
              description: '只有摘要',
              metadata: { title: '元数据标题' },
            },
            { url: 'https://empty.example.net/c', title: '没有正文' },
          ],
        },
      }),
    )

    const docs = await createAdapter().search(request)

    expect(docs).toHaveLength(2)
    expect(docs[0]).toMatchObject({
      url: 'https://news.example.com/a',
      sourceName: '示例新闻',
      title: '手表评测',
      publishedAt: '2026-11-30T00:00:00.000Z',
    })
    expect(docs[0]!.rawContent).toHaveLength(50)
    expect(docs[1]).toEqual({
      url: 'https://blog.example.org/b',
      sourceName: 'blog.example.org',
      title: '元数据标题',
      rawContent: '只有摘要',
      publishedAt: null,
    })
  })

  it('无法解析的发布时间记为 null', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        success: true,
        data: {
          web: [
            {
              url: 'https://a.example.com',
              title: 't',
              markdown: 'm',
              metadata: { publishedTime: '三天前' },
            },
          ],
        },
      }),
    )
    const [doc] = await createAdapter().search(request)
    expect(doc!.publishedAt).toBeNull()
  })

  it.each([
    [500, true],
    [429, true],
    [401, false],
    [400, false],
  ])('HTTP %i 转为 IntegrationError，可重试=%s', async (status, retryable) => {
    fetchMock.mockResolvedValue(jsonResponse({ success: false, error: 'boom' }, status))
    const error = await captureError(createAdapter().search(request))
    expect(error.capability).toBe('crawler')
    expect(error.retryable).toBe(retryable)
    expect(error.message).toContain(String(status))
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

  it('success: false 与返回格式不符不可重试', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ success: false, error: 'Invalid query' }))
    const failed = await captureError(createAdapter().search(request))
    expect(failed.retryable).toBe(false)
    expect(failed.message).toContain('Invalid query')

    fetchMock.mockResolvedValueOnce(
      jsonResponse({ success: true, data: { web: [{ url: 'not-a-url' }] } }),
    )
    expect((await captureError(createAdapter().search(request))).retryable).toBe(false)
  })
})
