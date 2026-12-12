/**
 * @file 采集 crawler-hub 适配器
 * @description 通过情报中心爬虫插件中心（intel-crawler-hub）按关键词采集网页：先经 hub 透传到其 Firecrawl 的 v2 search 拿到候选链接与摘要，再把这些链接作为一个批次提交 hub 的 Firecrawl scrape 任务抓取正文（同步等待；未完成时按批次轮询，到达超时后取消剩余任务并只用已完成的结果），抓取失败的链接退回搜索摘要。负责超时控制、错误转换为 IntegrationError 与返回数据的 Zod 校验；请求带 X-API-Key 与 X-Client-Name，日志不输出密钥。hub 本身没有搜索能力，搜索结果取决于其 Firecrawl 配置的搜索后端，未配置时返回空列表。
 */
import { Logger } from '@nestjs/common'
import { z } from 'zod'
import { describeNetworkError, IntegrationError } from '../../integration.error'
import {
  metadataString,
  type PageMetadata,
  PUBLISHED_TIME_KEYS,
  QUERY_SUFFIX,
  SITE_NAME_KEYS,
  isTimeoutError,
  toIsoOrNull,
} from '../crawl-metadata'
import type { CrawlRequest, CrawledDocument, CrawlerPort } from '../crawler.port'

export interface CrawlerHubAdapterOptions {
  /** hub 地址，如 http://hub.example.com:8800 */
  baseUrl: string
  apiKey: string
  /** 单个关键词（搜索 + 抓取正文）的总超时 */
  timeoutMs: number
  /** 单篇正文的最大字符数，超出部分截断 */
  maxContentChars: number
}

const CAPABILITY = 'crawler'
/** hub 面板按调用方筛选任务时使用 */
export const CRAWLER_HUB_CLIENT = 'knowframe'
/** 单次同步等待的上限；hub 接口允许 600 秒，过长会让请求长时间挂起 */
const MAX_WAIT_SEC = 60
/** 同步等待之外留给网络与 hub 处理的时间 */
const REQUEST_SLACK_MS = 15_000

const MetadataSchema = z.record(z.string(), z.unknown()).nullish()

const SearchResultSchema = z.object({
  url: z.url(),
  title: z.string().nullish(),
  description: z.string().nullish(),
  metadata: MetadataSchema,
})
type SearchResult = z.infer<typeof SearchResultSchema>

const SearchResponseSchema = z.object({
  success: z.boolean(),
  // 没有结果时 Firecrawl 返回 data: {}，不带 web 字段
  data: z.object({ web: z.array(SearchResultSchema).optional() }).optional(),
  error: z.string().optional(),
  warning: z.string().optional(),
})

const ScrapedPageSchema = z.object({
  url: z.string().nullish(),
  title: z.string().nullish(),
  markdown: z.string().nullish(),
  metadata: MetadataSchema,
})
type ScrapedPage = z.infer<typeof ScrapedPageSchema>

const BatchSchema = z.object({
  batch_id: z.string().min(1),
  done: z.boolean(),
  tasks: z.array(
    z.object({
      url: z.string(),
      status: z.string(),
      error: z.string().nullish(),
      result: ScrapedPageSchema.nullish(),
    }),
  ),
})
type Batch = z.infer<typeof BatchSchema>

export class CrawlerHubCrawlerAdapter implements CrawlerPort {
  private readonly logger = new Logger(CrawlerHubCrawlerAdapter.name)
  private readonly baseUrl: string

  constructor(private readonly options: CrawlerHubAdapterOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '')
  }

  async search(request: CrawlRequest): Promise<CrawledDocument[]> {
    const docs: CrawledDocument[] = []
    // 逐个关键词串行：hub 的 Firecrawl 并发池与其他系统共用
    for (const keyword of request.keywords) {
      const deadline = Date.now() + this.options.timeoutMs
      const query = `${keyword} ${QUERY_SUFFIX[request.sourceType]}`
      const hits = await this.searchOnce(query, request.limit, deadline)
      if (hits.length === 0) continue
      const pages = await this.scrape(
        hits.map(hit => hit.url),
        deadline,
      )
      docs.push(...hits.flatMap(hit => this.toDocument(hit, pages.get(hit.url))))
    }
    return docs
  }

  private async searchOnce(
    query: string,
    limit: number,
    deadline: number,
  ): Promise<SearchResult[]> {
    const raw = await this.request(
      'POST',
      '/api/raw/firecrawl/v2/search',
      { query, limit, sources: ['web'] },
      this.remainingMs(deadline),
    )
    const parsed = SearchResponseSchema.safeParse(raw)
    if (!parsed.success) {
      throw new IntegrationError(
        CAPABILITY,
        `crawler-hub 搜索返回格式不符合预期：${z.prettifyError(parsed.error)}`,
        false,
      )
    }
    if (!parsed.data.success) {
      throw new IntegrationError(
        CAPABILITY,
        `crawler-hub 搜索失败：${parsed.data.error ?? '未知错误'}`,
        false,
      )
    }
    const results = parsed.data.data?.web ?? []
    if (results.length === 0) {
      this.logger.warn({ msg: 'crawler-hub 搜索无结果', query, warning: parsed.data.warning })
    }
    return results
  }

  /** 返回抓取成功的页面，按提交的链接索引 */
  private async scrape(urls: string[], deadline: number): Promise<Map<string, ScrapedPage>> {
    let wait = this.waitSeconds(deadline)
    let batch = this.parseBatch(
      await this.request(
        'POST',
        '/api/firecrawl/tasks',
        {
          mode: 'scrape',
          urls,
          options: { formats: ['markdown'], onlyMainContent: true },
          client: CRAWLER_HUB_CLIENT,
          max_retries: 1,
          wait,
        },
        this.requestTimeoutMs(deadline, wait),
      ),
    )
    while (!batch.done) {
      wait = this.waitSeconds(deadline)
      if (wait <= 0) {
        await this.cancel(batch.batch_id)
        break
      }
      const path = `/api/batches/${encodeURIComponent(batch.batch_id)}?include_results=true&wait=${wait}`
      batch = this.parseBatch(
        await this.request('GET', path, undefined, this.requestTimeoutMs(deadline, wait)),
      )
    }

    const pages = new Map<string, ScrapedPage>()
    const failed: string[] = []
    for (const task of batch.tasks) {
      if (task.status === 'succeeded' && task.result) pages.set(task.url, task.result)
      else failed.push(task.url)
    }
    if (failed.length > 0) {
      this.logger.warn({
        msg: 'crawler-hub 部分链接未抓到正文，改用搜索摘要',
        batchId: batch.batch_id,
        done: batch.done,
        failed,
      })
    }
    return pages
  }

  private parseBatch(raw: unknown): Batch {
    const parsed = BatchSchema.safeParse(raw)
    if (!parsed.success) {
      throw new IntegrationError(
        CAPABILITY,
        `crawler-hub 任务返回格式不符合预期：${z.prettifyError(parsed.error)}`,
        false,
      )
    }
    return parsed.data
  }

  /** 超时后取消剩余任务，释放 hub 共用的并发池；取消失败不影响已拿到的结果 */
  private async cancel(batchId: string): Promise<void> {
    try {
      await this.request(
        'DELETE',
        `/api/batches/${encodeURIComponent(batchId)}`,
        undefined,
        REQUEST_SLACK_MS,
      )
    } catch (error) {
      this.logger.warn({
        msg: '取消 crawler-hub 批次失败',
        batchId,
        reason: error instanceof Error ? error.message : String(error),
      })
    }
  }

  private remainingMs(deadline: number): number {
    const remaining = deadline - Date.now()
    if (remaining <= 0) {
      throw new IntegrationError(
        CAPABILITY,
        `crawler-hub 采集超时（${this.options.timeoutMs}ms）`,
        true,
      )
    }
    return remaining
  }

  private waitSeconds(deadline: number): number {
    const available = Math.floor((deadline - Date.now() - REQUEST_SLACK_MS) / 1000)
    return Math.max(0, Math.min(MAX_WAIT_SEC, available))
  }

  private requestTimeoutMs(deadline: number, waitSec: number): number {
    return Math.min(this.remainingMs(deadline), waitSec * 1000 + REQUEST_SLACK_MS)
  }

  private async request(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body: Record<string, unknown> | undefined,
    timeoutMs: number,
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-API-Key': this.options.apiKey,
      'X-Client-Name': CRAWLER_HUB_CLIENT,
    }
    if (body) headers['Content-Type'] = 'application/json'

    let response: Response
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (error) {
      const message = isTimeoutError(error)
        ? `crawler-hub 请求超时（${timeoutMs}ms）`
        : `无法连接 crawler-hub：${describeNetworkError(error)}`
      throw new IntegrationError(CAPABILITY, message, true, { cause: error })
    }

    if (!response.ok) {
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500
      const detail = (await response.text().catch(() => '')).slice(0, 200)
      throw new IntegrationError(
        CAPABILITY,
        `crawler-hub 返回 HTTP ${response.status}：${detail}`,
        retryable,
      )
    }

    try {
      return await response.json()
    } catch (error) {
      throw new IntegrationError(CAPABILITY, 'crawler-hub 返回的不是合法 JSON', true, {
        cause: error,
      })
    }
  }

  private toDocument(hit: SearchResult, page: ScrapedPage | undefined): CrawledDocument[] {
    const content = (page?.markdown?.trim() || hit.description?.trim()) ?? ''
    if (!content) return []
    const metadata: PageMetadata = page?.metadata ?? hit.metadata
    const title =
      page?.title?.trim() || hit.title?.trim() || metadataString(metadata, ['title']) || hit.url
    return [
      {
        url: hit.url,
        sourceName:
          metadataString(page?.metadata, SITE_NAME_KEYS) ??
          metadataString(hit.metadata, SITE_NAME_KEYS) ??
          new URL(hit.url).hostname,
        title,
        rawContent: content.slice(0, this.options.maxContentChars),
        publishedAt: toIsoOrNull(
          metadataString(page?.metadata, PUBLISHED_TIME_KEYS) ??
            metadataString(hit.metadata, PUBLISHED_TIME_KEYS),
        ),
      },
    ]
  }
}
