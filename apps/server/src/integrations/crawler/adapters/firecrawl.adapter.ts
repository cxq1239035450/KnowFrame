/**
 * @file 采集 Firecrawl 适配器
 * @description 调用 Firecrawl v2 search 接口按关键词搜索网页并抓取正文（markdown），转换为项目自己的 CrawledDocument；负责超时控制、错误转换为 IntegrationError 与返回数据的 Zod 校验。
 */
import { Logger } from '@nestjs/common'
import { IntelSourceType } from '@knowframe/shared'
import { z } from 'zod'
import { describeNetworkError, IntegrationError } from '../../integration.error'
import type { CrawlRequest, CrawledDocument, CrawlerPort } from '../crawler.port'

export interface FirecrawlAdapterOptions {
  apiUrl: string
  /** 自部署且未开启鉴权时为空 */
  apiKey?: string
  timeoutMs: number
  /** 单篇正文的最大字符数，超出部分截断 */
  maxContentChars: number
}

const CAPABILITY = 'crawler'

/** 按来源类型追加检索词，让同一关键词分别命中行业、竞品与参考内容 */
const QUERY_SUFFIX: Record<IntelSourceType, string> = {
  [IntelSourceType.INDUSTRY]: '行业动态',
  [IntelSourceType.COMPETITOR]: '竞品 评测',
  [IntelSourceType.REFERENCE]: '宣传片 案例',
}

const PUBLISHED_TIME_KEYS = [
  'publishedTime',
  'article:published_time',
  'og:article:published_time',
  'datePublished',
]
const SITE_NAME_KEYS = ['ogSiteName', 'og:site_name']

const SearchResultSchema = z.object({
  url: z.url(),
  title: z.string().nullish(),
  description: z.string().nullish(),
  markdown: z.string().nullish(),
  metadata: z.record(z.string(), z.unknown()).nullish(),
})
type SearchResult = z.infer<typeof SearchResultSchema>

const SearchResponseSchema = z.object({
  success: z.boolean(),
  // 没有结果时 Firecrawl 返回 data: {}，不带 web 字段
  data: z.object({ web: z.array(SearchResultSchema).optional() }).optional(),
  error: z.string().optional(),
  warning: z.string().optional(),
})

function metadataString(metadata: SearchResult['metadata'], keys: string[]): string | undefined {
  for (const key of keys) {
    const value = metadata?.[key]
    const first = Array.isArray(value) ? value[0] : value
    if (typeof first === 'string' && first.trim()) return first.trim()
  }
  return undefined
}

/** fetch 超时抛出的是 DOMException，跨 realm 时 instanceof Error 不成立，按 name 判断 */
function errorName(error: unknown): string | undefined {
  return typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    typeof error.name === 'string'
    ? error.name
    : undefined
}

function toIsoOrNull(value: string | undefined): string | null {
  if (!value) return null
  const time = Date.parse(value)
  return Number.isNaN(time) ? null : new Date(time).toISOString()
}

export class FirecrawlCrawlerAdapter implements CrawlerPort {
  private readonly logger = new Logger(FirecrawlCrawlerAdapter.name)
  private readonly endpoint: string

  constructor(private readonly options: FirecrawlAdapterOptions) {
    this.endpoint = `${options.apiUrl.replace(/\/+$/, '')}/v2/search`
  }

  async search(request: CrawlRequest): Promise<CrawledDocument[]> {
    const docs: CrawledDocument[] = []
    // 逐个关键词串行请求：每次搜索都会抓取结果页正文，并发过高容易压垮自部署实例
    for (const keyword of request.keywords) {
      const query = `${keyword} ${QUERY_SUFFIX[request.sourceType]}`
      const results = await this.searchOnce(query, request.limit)
      docs.push(...results.flatMap(result => this.toDocument(result)))
    }
    return docs
  }

  private async searchOnce(query: string, limit: number): Promise<SearchResult[]> {
    const raw = await this.post({
      query,
      limit,
      sources: ['web'],
      scrapeOptions: { formats: ['markdown'], onlyMainContent: true },
    })
    const parsed = SearchResponseSchema.safeParse(raw)
    if (!parsed.success) {
      throw new IntegrationError(
        CAPABILITY,
        `Firecrawl 返回格式不符合预期：${z.prettifyError(parsed.error)}`,
        false,
      )
    }
    if (!parsed.data.success) {
      throw new IntegrationError(
        CAPABILITY,
        `Firecrawl 搜索失败：${parsed.data.error ?? '未知错误'}`,
        false,
      )
    }
    const results = parsed.data.data?.web ?? []
    if (results.length === 0) {
      this.logger.warn({ msg: 'Firecrawl 搜索无结果', query, warning: parsed.data.warning })
    }
    return results
  }

  private async post(body: Record<string, unknown>): Promise<unknown> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (this.options.apiKey) headers.Authorization = `Bearer ${this.options.apiKey}`

    let response: Response
    try {
      response = await fetch(this.endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.options.timeoutMs),
      })
    } catch (error) {
      const message =
        errorName(error) === 'TimeoutError'
          ? `Firecrawl 请求超时（${this.options.timeoutMs}ms）`
          : `无法连接 Firecrawl：${describeNetworkError(error)}`
      throw new IntegrationError(CAPABILITY, message, true, { cause: error })
    }

    if (!response.ok) {
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500
      const detail = (await response.text().catch(() => '')).slice(0, 200)
      throw new IntegrationError(
        CAPABILITY,
        `Firecrawl 返回 HTTP ${response.status}：${detail}`,
        retryable,
      )
    }

    try {
      return await response.json()
    } catch (error) {
      throw new IntegrationError(CAPABILITY, 'Firecrawl 返回的不是合法 JSON', true, {
        cause: error,
      })
    }
  }

  private toDocument(result: SearchResult): CrawledDocument[] {
    const content = (result.markdown ?? result.description ?? '').trim()
    if (!content) return []
    const title = result.title?.trim() || metadataString(result.metadata, ['title']) || result.url
    return [
      {
        url: result.url,
        sourceName: metadataString(result.metadata, SITE_NAME_KEYS) ?? new URL(result.url).hostname,
        title,
        rawContent: content.slice(0, this.options.maxContentChars),
        publishedAt: toIsoOrNull(metadataString(result.metadata, PUBLISHED_TIME_KEYS)),
      },
    ]
  }
}
