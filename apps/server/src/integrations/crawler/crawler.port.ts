/**
 * @file 采集能力接口
 * @description 定义按关键词与来源类型采集外部内容的接口及注入 token。
 */
import type { IntelSourceType } from '@knowframe/shared'

export const CRAWLER_PORT = Symbol('CRAWLER_PORT')

export interface CrawlRequest {
  keywords: string[]
  sourceType: IntelSourceType
  /** 每个关键词最多返回的条数 */
  limit: number
}

export interface CrawledDocument {
  url: string
  sourceName: string
  title: string
  /** 原始内容，可能含 HTML 与多余空白，由情报管线清洗 */
  rawContent: string
  publishedAt: string | null
}

export interface CrawlerPort {
  search(request: CrawlRequest): Promise<CrawledDocument[]>
}
