/**
 * @file 知识入库服务
 * @description 负责把情报资料与审核通过的作品写入知识库：生成向量、创建条目与首个版本；按幂等键去重，重复调用不会产生重复数据。
 */
import { Inject, Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { DataSource, In, Repository } from 'typeorm'
import { KnowledgeEntryKind, type Provenance, type VideoDeliverable } from '@knowframe/shared'
import { IntegrationError } from '@integrations/integration.error'
import { LLM_PORT, type LlmPort } from '@integrations/llm/llm.port'
import { isUniqueViolation } from '@utils/db-error.util'
import { KnowledgeEntryEntity } from '../entities/knowledge-entry.entity'
import { KnowledgeVersionEntity } from '../entities/knowledge-version.entity'
import { EMBEDDING_DIMENSIONS } from '../knowledge.constants'

export interface IngestSourceInput {
  title: string
  content: string
  contentHash: string
  provenance: Provenance
}

export interface ArchiveWorkInput {
  taskId: string
  title: string
  requirement: string
  deliverable: VideoDeliverable
  round: number
  reviewComments: string
}

interface NewEntry {
  kind: KnowledgeEntryKind
  title: string
  category: string | null
  sourceKey: string
  content: string
  sourceUrl: string | null
  metadata: Record<string, unknown>
  embedding: number[]
}

export const sourceKeyOfIntel = (contentHash: string): string => `intel:${contentHash}`
export const sourceKeyOfTask = (taskId: string): string => `task:${taskId}`

@Injectable()
export class KnowledgeIngestService {
  private readonly logger = new Logger(KnowledgeIngestService.name)

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(KnowledgeEntryEntity)
    private readonly entryRepository: Repository<KnowledgeEntryEntity>,
    @Inject(LLM_PORT) private readonly llm: LlmPort,
  ) {}

  /** 写入外部资料，返回新建条目数；已入库的内容哈希会被跳过 */
  async ingestSources(items: IngestSourceInput[]): Promise<number> {
    const unique = [...new Map(items.map(item => [sourceKeyOfIntel(item.contentHash), item])).entries()]
    if (unique.length === 0) return 0

    const existing = await this.entryRepository.find({
      where: { sourceKey: In(unique.map(([key]) => key)) },
      select: { sourceKey: true },
    })
    const existingKeys = new Set(existing.map(entry => entry.sourceKey))
    const fresh = unique.filter(([key]) => !existingKeys.has(key))
    if (fresh.length === 0) return 0

    const embeddings = await this.embed(fresh.map(([, item]) => `${item.title}\n${item.content}`))
    let created = 0
    for (const [index, [sourceKey, item]] of fresh.entries()) {
      const inserted = await this.createEntry({
        kind: KnowledgeEntryKind.SOURCE,
        title: item.title,
        category: item.provenance.sourceType,
        sourceKey,
        content: item.content,
        sourceUrl: item.provenance.sourceUrl,
        metadata: { provenance: item.provenance, contentHash: item.contentHash },
        embedding: embeddings[index]!,
      })
      if (inserted) created++
    }
    this.logger.log({ msg: '资料入库完成', received: items.length, created })
    return created
  }

  /** 归档审核通过的作品与复盘；同一任务只归档一次 */
  async archiveWork(input: ArchiveWorkInput): Promise<void> {
    const sourceKey = sourceKeyOfTask(input.taskId)
    if (await this.entryRepository.exists({ where: { sourceKey } })) return

    const content = buildWorkContent(input)
    const [embedding] = await this.embed([content])
    await this.createEntry({
      kind: KnowledgeEntryKind.WORK,
      title: input.title,
      category: 'video',
      sourceKey,
      content,
      sourceUrl: null,
      metadata: {
        taskId: input.taskId,
        round: input.round,
        qcScore: input.deliverable.qc.score,
        videoKey: input.deliverable.videoKey,
        citations: input.deliverable.citations,
      },
      embedding: embedding!,
    })
    this.logger.log({ msg: '作品归档完成', taskId: input.taskId })
  }

  private async embed(texts: string[]): Promise<number[][]> {
    const vectors = await this.llm.embed({ texts, dimensions: EMBEDDING_DIMENSIONS })
    if (vectors.length !== texts.length || vectors.some(v => v.length !== EMBEDDING_DIMENSIONS)) {
      throw new IntegrationError('llm', `向量数量或维度与预期（${EMBEDDING_DIMENSIONS}）不一致`, false)
    }
    return vectors
  }

  /** 返回 false 表示幂等键已存在（并发写入时由唯一约束兜底） */
  private async createEntry(entry: NewEntry): Promise<boolean> {
    try {
      await this.dataSource.transaction(async manager => {
        const saved = await manager.save(
          manager.create(KnowledgeEntryEntity, {
            kind: entry.kind,
            title: entry.title,
            category: entry.category,
            sourceKey: entry.sourceKey,
            currentVersion: 1,
          }),
        )
        await manager.save(
          manager.create(KnowledgeVersionEntity, {
            entryId: saved.id,
            version: 1,
            content: entry.content,
            sourceUrl: entry.sourceUrl,
            metadata: entry.metadata,
            embedding: entry.embedding,
          }),
        )
      })
      return true
    } catch (error) {
      if (isUniqueViolation(error)) return false
      throw error
    }
  }
}

export function buildWorkContent(input: ArchiveWorkInput): string {
  return [
    `作品：${input.title}`,
    `需求：${input.requirement}`,
    `脚本：${input.deliverable.script}`,
    `质检得分：${input.deliverable.qc.score}`,
    `返工轮数：${input.round}`,
    `审核意见：${input.reviewComments || '无'}`,
  ].join('\n')
}
