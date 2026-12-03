/**
 * @file 采集执行服务
 * @description 执行一次完整采集：采集 → 管线处理 → 保存新资料 → 写入知识库 → 发出完成事件。整个过程幂等，可被队列安全重试。
 */
import { Injectable, Logger } from '@nestjs/common'
import { EventEmitter2 } from '@nestjs/event-emitter'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Repository } from 'typeorm'
import { KnowledgeIngestService } from '@modules/knowledge/ingest/knowledge-ingest.service'
import { IntelCollectorService } from './collectors/intel-collector.service'
import { IntelItemEntity } from './entities/intel-item.entity'
import { IntelEvent, type IntelCollectCompletedEvent } from './intel.events'
import type { IntelCollectJobData } from './intel.types'
import { type PreparedIntelItem, runIntelPipeline } from './pipeline/intel-pipeline'

@Injectable()
export class IntelCollectService {
  private readonly logger = new Logger(IntelCollectService.name)

  constructor(
    private readonly collector: IntelCollectorService,
    @InjectRepository(IntelItemEntity)
    private readonly intelRepository: Repository<IntelItemEntity>,
    private readonly knowledgeIngest: KnowledgeIngestService,
    private readonly events: EventEmitter2,
  ) {}

  async collect(job: IntelCollectJobData): Promise<IntelCollectCompletedEvent> {
    const collected = await this.collector.collect(job.keywords)
    const items = runIntelPipeline(collected, new Date().toISOString())
    const newItemCount = await this.saveNew(job.taskId, items)
    await this.knowledgeIngest.ingestSources(items)

    const result: IntelCollectCompletedEvent = { taskId: job.taskId, itemCount: items.length, newItemCount }
    this.logger.log({ msg: '采集完成', collected: collected.length, ...result })
    await this.events.emitAsync(IntelEvent.COLLECT_COMPLETED, result)
    return result
  }

  private async saveNew(taskId: string, items: PreparedIntelItem[]): Promise<number> {
    if (items.length === 0) return 0
    const existing = await this.intelRepository.find({
      where: { contentHash: In(items.map(item => item.contentHash)) },
      select: { contentHash: true },
    })
    const known = new Set(existing.map(item => item.contentHash))
    const fresh = items.filter(item => !known.has(item.contentHash))
    if (fresh.length === 0) return 0

    await this.intelRepository
      .createQueryBuilder()
      .insert()
      .into(IntelItemEntity)
      .values(
        fresh.map(item => ({
          taskId,
          title: item.title,
          content: item.content,
          contentHash: item.contentHash,
          sourceType: item.provenance.sourceType,
          sourceUrl: item.provenance.sourceUrl,
          sourceName: item.provenance.sourceName,
          fetchedAt: new Date(item.provenance.fetchedAt),
          publishedAt: item.provenance.publishedAt ? new Date(item.provenance.publishedAt) : null,
        })),
      )
      // 并发采集到同一内容时由唯一索引兜底
      .orIgnore()
      .execute()
    return fresh.length
  }
}
