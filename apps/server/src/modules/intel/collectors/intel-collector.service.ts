/**
 * @file 采集器
 * @description 通过采集能力接口按行业、竞品、参考三类来源并行采集原始文档。
 */
import { Inject, Injectable } from '@nestjs/common'
import { IntelSourceType } from '@knowframe/shared'
import { CRAWLER_PORT, type CrawlerPort } from '@integrations/crawler/crawler.port'
import type { CollectedDocument } from '../pipeline/intel-pipeline'

/** 每个关键词、每类来源最多采集的条数 */
export const PER_KEYWORD_LIMIT = 3

const SOURCE_TYPES = Object.values(IntelSourceType)

@Injectable()
export class IntelCollectorService {
  constructor(@Inject(CRAWLER_PORT) private readonly crawler: CrawlerPort) {}

  async collect(keywords: string[]): Promise<CollectedDocument[]> {
    const results = await Promise.all(
      SOURCE_TYPES.map(async sourceType => {
        const docs = await this.crawler.search({ keywords, sourceType, limit: PER_KEYWORD_LIMIT })
        return docs.map(doc => ({ sourceType, doc }))
      }),
    )
    return results.flat()
  }
}
