/**
 * @file 采集 mock 适配器
 * @description 按关键词生成确定性的示例文档；内容带有 HTML 与多余空白，并包含一条重复内容，用于验证清洗与去重。
 */
import { IntelSourceType } from '@knowframe/shared'
import type { CrawlRequest, CrawledDocument, CrawlerPort } from '../crawler.port'

const SOURCE_LABELS: Record<IntelSourceType, string> = {
  [IntelSourceType.INDUSTRY]: '行业动态',
  [IntelSourceType.COMPETITOR]: '竞品内容',
  [IntelSourceType.REFERENCE]: '参考素材',
}

export class MockCrawlerAdapter implements CrawlerPort {
  async search(request: CrawlRequest): Promise<CrawledDocument[]> {
    const label = SOURCE_LABELS[request.sourceType]
    return request.keywords.flatMap(keyword =>
      Array.from({ length: request.limit }, (_, i) => {
        // 最后一条与第一条内容相同，模拟不同页面转载同一篇文章
        const contentIndex = i === request.limit - 1 && request.limit > 1 ? 0 : i
        return {
          url: `https://mock.knowframe.dev/${request.sourceType}/${encodeURIComponent(keyword)}/${i + 1}`,
          sourceName: `Mock ${label}`,
          title: `${keyword} ${label} 第 ${i + 1} 篇`,
          rawContent: `<article>\n  <h1>${keyword}${label}</h1>\n  <p>关于 ${keyword} 的${label}摘要 ${contentIndex + 1}：市场关注度持续上升，用户更看重效率与体验。</p>\n</article>`,
          publishedAt: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
        }
      }),
    )
  }
}
