/**
 * @file 采集器
 * @description 按采集批次记录的采集方式获取原始文档：agent 方式组织采集要求交给 Agent 搜索并抓取网页（按批次 id 幂等），crawler 方式按来源类型并行调用采集能力接口。只负责获取文档并标明执行引擎，不做清洗与去重。
 */
import { Inject, Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { IntelCollector, type IntelSourceType } from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import { CRAWLER_PORT, type CrawlerPort } from '@integrations/crawler/crawler.port'
import { collectJobId } from '../intel.types'
import type { CollectedDocument } from '../pipeline/intel-pipeline'
import { buildIntelCollectPrompt } from './intel-collect-prompt'

/** crawler 方式下每个关键词、每类来源最多采集的条数 */
export const PER_KEYWORD_LIMIT = 3

export interface CollectRequest {
  collectionId: string
  collector: IntelCollector
  keywords: string[]
  sourceTypes: IntelSourceType[]
  /** 企业画像要点（buildEnterpriseProfileDigest），结合画像优化 Agent 结果；不结合为 null */
  profileDigest?: string | null
}

export interface CollectOutcome {
  documents: CollectedDocument[]
  /** 实际执行采集的引擎 */
  engine: string
}

@Injectable()
export class IntelCollectorService {
  /** 新建采集批次时使用的采集方式 */
  readonly mode: IntelCollector
  private readonly crawlerProvider: string
  private readonly maxItems: number
  private readonly timeoutMs: number

  constructor(
    @Inject(CRAWLER_PORT) private readonly crawler: CrawlerPort,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    config: ConfigService<Env, true>,
  ) {
    this.mode = config.get('INTEL_COLLECTOR', { infer: true })
    this.crawlerProvider = config.get('CRAWLER_PROVIDER', { infer: true })
    this.maxItems = config.get('INTEL_MAX_ITEMS', { infer: true })
    this.timeoutMs = config.get('INTEL_COLLECT_TIMEOUT_MS', { infer: true })
  }

  collect(request: CollectRequest): Promise<CollectOutcome> {
    return request.collector === IntelCollector.AGENT
      ? this.collectByAgent(request)
      : this.collectByCrawler(request)
  }

  private async collectByAgent(request: CollectRequest): Promise<CollectOutcome> {
    const result = await this.agent.collectIntel({
      idempotencyKey: collectJobId({ id: request.collectionId }),
      prompt: buildIntelCollectPrompt({
        keywords: request.keywords,
        sourceTypes: request.sourceTypes,
        maxItems: this.maxItems,
        profileDigest: request.profileDigest,
      }),
      maxItems: this.maxItems,
      timeoutMs: this.timeoutMs,
    })
    const wanted = new Set(request.sourceTypes)
    // Agent 可能返回未要求的来源类型，或超出条数上限，这里统一收敛
    const documents = result.documents
      .filter(doc => wanted.has(doc.sourceType))
      .slice(0, this.maxItems)
      .map(doc => ({
        sourceType: doc.sourceType,
        doc: {
          url: doc.url,
          sourceName: doc.sourceName,
          title: doc.title,
          rawContent: doc.content,
          publishedAt: doc.publishedAt,
        },
      }))
    return { documents, engine: result.engine }
  }

  private async collectByCrawler(request: CollectRequest): Promise<CollectOutcome> {
    const results = await Promise.all(
      request.sourceTypes.map(async sourceType => {
        const docs = await this.crawler.search({
          keywords: request.keywords,
          sourceType,
          limit: PER_KEYWORD_LIMIT,
        })
        return docs.map(doc => ({ sourceType, doc }))
      }),
    )
    return { documents: results.flat(), engine: this.crawlerProvider }
  }
}
