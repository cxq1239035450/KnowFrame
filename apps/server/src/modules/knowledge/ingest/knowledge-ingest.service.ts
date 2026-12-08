/**
 * @file 知识入库服务
 * @description 负责把审批通过的入库候选与审核通过的作品写入知识库：生成向量、创建条目与版本；按幂等键去重，内容变化时新增版本而不覆盖历史，重复调用不会产生重复数据。元数据带 slotKey 的候选（如版位画像）按槽位写入同一条目：每个候选追加一个版本，只有不比当前版本旧的画像版本才移动当前版本。
 */
import { Inject, Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { DataSource, Repository } from 'typeorm'
import { KnowledgeEntryKind, type VideoDeliverable } from '@knowframe/shared'
import { IntegrationError } from '@integrations/integration.error'
import { LLM_PORT, type LlmPort } from '@integrations/llm/llm.port'
import { isUniqueViolation } from '@utils/db-error.util'
import { KnowledgeEntryEntity } from '../entities/knowledge-entry.entity'
import { KnowledgeVersionEntity } from '../entities/knowledge-version.entity'
import { EMBEDDING_DIMENSIONS } from '../knowledge.constants'

export interface ArchiveWorkInput {
  taskId: string
  title: string
  requirement: string
  deliverable: VideoDeliverable
  round: number
  reviewComments: string
}

/** 审批通过的入库候选 */
export interface CandidateIngestInput {
  /**
   * 幂等键，与候选的 sourceKey 一致；metadata.slotKey 为非空字符串时改用 slotKey 作为条目幂等键，
   * 候选的 sourceKey 记入版本元数据的 candidateSourceKey
   */
  sourceKey: string
  kind: KnowledgeEntryKind
  title: string
  category: string | null
  content: string
  sourceUrl: string | null
  metadata: Record<string, unknown>
}

export interface CandidateIngestResult {
  entryId: string
  /** false 表示该候选已写入过（幂等键已有条目，或槽位条目已有该候选的版本），本次未写入 */
  created: boolean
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
const sourceKeyOfTask = (taskId: string): string => `task:${taskId}`

/** 候选元数据中的槽位键；同一槽位的候选写入同一条目的不同版本 */
export function slotKeyOf(metadata: Record<string, unknown>): string | null {
  const slotKey = metadata.slotKey
  return typeof slotKey === 'string' && slotKey.trim() ? slotKey.trim() : null
}

/**
 * 新版本是否成为当前版本：画像版本号不小于当前版本的画像版本号时移动；任一方缺少版本号时移动，
 * 避免晚审批的旧画像顶替已生效的新画像
 */
export function shouldMoveCurrentVersion(
  incoming: Record<string, unknown>,
  current: Record<string, unknown> | null | undefined,
): boolean {
  const next = incoming.personaVersion
  const now = current?.personaVersion
  if (typeof next !== 'number' || typeof now !== 'number') return true
  return next >= now
}

@Injectable()
export class KnowledgeIngestService {
  private readonly logger = new Logger(KnowledgeIngestService.name)

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(KnowledgeEntryEntity)
    private readonly entryRepository: Repository<KnowledgeEntryEntity>,
    @Inject(LLM_PORT) private readonly llm: LlmPort,
  ) {}

  /**
   * 写入审批通过的入库候选；同一幂等键只写入一次，已存在时返回已有条目。
   * 带 slotKey 的候选按槽位写入，见 ingestSlotCandidate。
   */
  async ingestCandidate(input: CandidateIngestInput): Promise<CandidateIngestResult> {
    const slotKey = slotKeyOf(input.metadata)
    if (slotKey) return this.ingestSlotCandidate(slotKey, input)

    const existing = await this.findEntryId(input.sourceKey)
    if (existing) return { entryId: existing, created: false }

    const [embedding] = await this.embed([`${input.title}\n${input.content}`])
    const entryId = await this.createEntry({ ...input, embedding: embedding! })
    if (entryId) {
      this.logger.log({ msg: '入库候选写入完成', sourceKey: input.sourceKey, entryId })
      return { entryId, created: true }
    }
    const raced = await this.findEntryId(input.sourceKey)
    if (!raced) throw new Error(`知识条目写入冲突后未找到：${input.sourceKey}`)
    return { entryId: raced, created: false }
  }

  /**
   * 按槽位写入候选：槽位条目不存在时新建（版本 1）；已存在时在行锁内追加版本，按画像版本号决定是否移动当前版本。
   * 同一候选（candidateSourceKey）在槽位条目中只写入一次。
   */
  private async ingestSlotCandidate(
    slotKey: string,
    input: CandidateIngestInput,
  ): Promise<CandidateIngestResult> {
    let entryId = await this.findEntryId(slotKey)
    if (entryId && (await this.hasCandidateVersion(entryId, input.sourceKey))) {
      return { entryId, created: false }
    }

    const [embedding] = await this.embed([`${input.title}\n${input.content}`])
    const metadata = { ...input.metadata, candidateSourceKey: input.sourceKey }
    if (!entryId) {
      const created = await this.createEntry({
        ...input,
        sourceKey: slotKey,
        metadata,
        embedding: embedding!,
      })
      if (created) {
        this.logger.log({
          msg: '槽位条目已创建',
          slotKey,
          sourceKey: input.sourceKey,
          entryId: created,
        })
        return { entryId: created, created: true }
      }
      // 并发审批同一槽位时由唯一约束兜底，改为追加版本
      entryId = await this.findEntryId(slotKey)
      if (!entryId) throw new Error(`知识条目写入冲突后未找到：${slotKey}`)
    }
    return this.appendSlotVersion(entryId, input, metadata, embedding!)
  }

  private async appendSlotVersion(
    entryId: string,
    input: CandidateIngestInput,
    metadata: Record<string, unknown>,
    embedding: number[],
  ): Promise<CandidateIngestResult> {
    return this.dataSource.transaction(async manager => {
      const entry = await manager.findOneOrFail(KnowledgeEntryEntity, {
        where: { id: entryId },
        lock: { mode: 'pessimistic_write' },
      })
      const versions = await manager.find(KnowledgeVersionEntity, {
        where: { entryId },
        select: { version: true, metadata: true },
      })
      if (versions.some(row => row.metadata?.candidateSourceKey === input.sourceKey)) {
        return { entryId, created: false }
      }
      // 旧画像追加后不移动当前版本，新版本号必须取已有最大版本号之后，不能用 currentVersion + 1
      const version = Math.max(entry.currentVersion, ...versions.map(row => row.version)) + 1
      const current = versions.find(row => row.version === entry.currentVersion)
      const moved = shouldMoveCurrentVersion(metadata, current?.metadata)
      await manager.save(
        manager.create(KnowledgeVersionEntity, {
          entryId,
          version,
          content: input.content,
          sourceUrl: input.sourceUrl,
          metadata,
          embedding,
        }),
      )
      if (moved) {
        await manager.update(
          KnowledgeEntryEntity,
          { id: entryId },
          { currentVersion: version, title: input.title },
        )
      }
      this.logger.log({
        msg: '槽位条目已追加版本',
        entryId,
        sourceKey: input.sourceKey,
        version,
        moved,
      })
      return { entryId, created: true }
    })
  }

  private async hasCandidateVersion(entryId: string, candidateSourceKey: string): Promise<boolean> {
    const rows: unknown[] = await this.dataSource.query(
      `SELECT 1 FROM knowledge_versions
       WHERE entry_id = $1 AND metadata ->> 'candidateSourceKey' = $2
       LIMIT 1`,
      [entryId, candidateSourceKey],
    )
    return rows.length > 0
  }

  /**
   * 归档审核通过的作品与复盘；同一任务只归档一次。
   * 原调用方（任务编排的审核通过流程）已移除，当前没有调用方，保留供后续接入作品归档时使用。
   */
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
      throw new IntegrationError(
        'llm',
        `向量数量或维度与预期（${EMBEDDING_DIMENSIONS}）不一致`,
        false,
      )
    }
    return vectors
  }

  private async findEntryId(sourceKey: string): Promise<string | null> {
    const entry = await this.entryRepository.findOne({ where: { sourceKey }, select: { id: true } })
    return entry?.id ?? null
  }

  /** 返回新条目 id；返回 null 表示幂等键已存在（并发写入时由唯一约束兜底） */
  private async createEntry(entry: NewEntry): Promise<string | null> {
    try {
      return await this.dataSource.transaction(async manager => {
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
        return saved.id
      })
    } catch (error) {
      if (isUniqueViolation(error)) return null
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
