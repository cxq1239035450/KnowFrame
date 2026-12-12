/**
 * @file 知识入库服务
 * @description 负责把审批通过的入库候选与审核通过的作品写入知识库：生成向量、创建条目（带候选的归属企业）与版本。候选入库分两步：embedCandidate 在事务外调用外部模型生成向量，ingestCandidate 只在调用方传入的事务内写库、不开启新事务；在当前企业内按幂等键去重，内容变化时新增版本而不覆盖历史，重复调用不会产生重复数据。元数据带 slotKey 的候选（如版位画像）按槽位写入同一条目：每个候选追加一个版本，只有不比当前版本旧的画像版本才移动当前版本。
 */
import { Inject, Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { DataSource, type EntityManager, Repository } from 'typeorm'
import { KnowledgeEntryKind, type VideoDeliverable } from '@knowframe/shared'
import { workspaceProfileId } from '@common/workspace/workspace-owner'
import { BusinessException } from '@exceptions/business.exception'
import { IntegrationError } from '@integrations/integration.error'
import { LLM_PORT, type LlmPort } from '@integrations/llm/llm.port'
import { KnowledgeEntryEntity } from '../entities/knowledge-entry.entity'
import { KnowledgeVersionEntity } from '../entities/knowledge-version.entity'
import { scopeToProfile } from '../knowledge-profile-scope'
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
  /** 归属企业画像 id；新建条目时写入，槽位条目追加版本时保持原归属 */
  profileId: string | null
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
  profileId: string | null
  content: string
  sourceUrl: string | null
  metadata: Record<string, unknown>
  embedding: number[]
}

/** 入库候选参与向量化的文本；审批时在事务外按它生成向量，行锁内再据此确认内容未变 */
export function candidateEmbeddingText(
  input: Pick<CandidateIngestInput, 'title' | 'content'>,
): string {
  return `${input.title}\n${input.content}`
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

  /** 为入库候选生成向量；会调用外部模型，必须在事务与行锁之外调用 */
  async embedCandidate(input: CandidateIngestInput): Promise<number[]> {
    const [embedding] = await this.embed([candidateEmbeddingText(input)])
    return embedding!
  }

  /**
   * 在调用方的事务内写入审批通过的入库候选，使用事务外预先生成的向量；同一幂等键只写入一次，
   * 已存在时返回已有条目。不开启新事务，也不调用外部服务，调用方提交或回滚决定写入是否生效。
   * 带 slotKey 的候选按槽位写入，见 ingestSlotCandidate。
   */
  async ingestCandidate(
    manager: EntityManager,
    input: CandidateIngestInput,
    embedding: number[],
  ): Promise<CandidateIngestResult> {
    if (embedding.length !== EMBEDDING_DIMENSIONS) {
      throw new Error(`入库向量维度 ${embedding.length} 与预期（${EMBEDDING_DIMENSIONS}）不一致`)
    }
    if (workspaceProfileId(input.profileId) && !input.profileId) {
      throw BusinessException.invalidState('入库候选缺少当前企业归属，请核对来源')
    }
    const slotKey = slotKeyOf(input.metadata)
    if (slotKey) return this.ingestSlotCandidate(manager, slotKey, input, embedding)

    const existing = await this.findEntryId(manager, input.sourceKey)
    if (existing) return { entryId: existing, created: false }

    const entryId = await this.createEntry(manager, { ...input, embedding })
    if (entryId) {
      this.logger.log({ msg: '入库候选写入完成', sourceKey: input.sourceKey, entryId })
      return { entryId, created: true }
    }
    const raced = await this.findEntryId(manager, input.sourceKey)
    if (!raced) throw new Error(`知识条目写入冲突后未找到：${input.sourceKey}`)
    return { entryId: raced, created: false }
  }

  /**
   * 按槽位写入候选：槽位条目不存在时新建（版本 1）；已存在时在行锁内追加版本，按画像版本号决定是否移动当前版本。
   * 同一候选（candidateSourceKey）在槽位条目中只写入一次。
   */
  private async ingestSlotCandidate(
    manager: EntityManager,
    slotKey: string,
    input: CandidateIngestInput,
    embedding: number[],
  ): Promise<CandidateIngestResult> {
    const metadata = { ...input.metadata, candidateSourceKey: input.sourceKey }
    let entryId = await this.findEntryId(manager, slotKey)
    if (!entryId) {
      const created = await this.createEntry(manager, {
        ...input,
        sourceKey: slotKey,
        metadata,
        embedding,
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
      // 并发审批同一槽位时由唯一约束兜底（插入忽略冲突），改为追加版本
      entryId = await this.findEntryId(manager, slotKey)
      if (!entryId) throw new Error(`知识条目写入冲突后未找到：${slotKey}`)
    }
    return this.appendSlotVersion(manager, entryId, input, metadata, embedding)
  }

  private async appendSlotVersion(
    manager: EntityManager,
    entryId: string,
    input: CandidateIngestInput,
    metadata: Record<string, unknown>,
    embedding: number[],
  ): Promise<CandidateIngestResult> {
    // 条目行锁使同一槽位的版本号分配串行执行，(entryId, version) 唯一约束兜底
    const entry = await manager.findOneOrFail(KnowledgeEntryEntity, {
      where: scopeToProfile<KnowledgeEntryEntity>({ id: entryId }),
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
  }

  /**
   * 归档审核通过的作品与复盘；同一任务只归档一次。
   * 原调用方（任务编排的审核通过流程）已移除，当前没有调用方，保留供后续接入作品归档时使用。
   */
  async archiveWork(input: ArchiveWorkInput): Promise<void> {
    const sourceKey = sourceKeyOfTask(input.taskId)
    const where = scopeToProfile<KnowledgeEntryEntity>({ sourceKey })
    if (await this.entryRepository.exists({ where })) return

    const content = buildWorkContent(input)
    const [embedding] = await this.embed([content])
    await this.dataSource.transaction(manager =>
      this.createEntry(manager, {
        kind: KnowledgeEntryKind.WORK,
        title: input.title,
        category: 'video',
        sourceKey,
        profileId: workspaceProfileId(),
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
      }),
    )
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

  private async findEntryId(manager: EntityManager, sourceKey: string): Promise<string | null> {
    const entry = await manager.findOne(KnowledgeEntryEntity, {
      where: scopeToProfile<KnowledgeEntryEntity>({ sourceKey }),
      select: { id: true },
    })
    return entry?.id ?? null
  }

  /**
   * 在给定事务内新建条目与版本 1，返回新条目 id；返回 null 表示幂等键已存在。
   * 用忽略冲突的插入代替捕获唯一约束错误：PostgreSQL 中语句报错会使整个事务失效，调用方无法继续使用同一事务。
   */
  private async createEntry(manager: EntityManager, entry: NewEntry): Promise<string | null> {
    const result = await manager
      .createQueryBuilder()
      .insert()
      .into(KnowledgeEntryEntity)
      .values({
        kind: entry.kind,
        title: entry.title,
        category: entry.category,
        sourceKey: entry.sourceKey,
        profileId: entry.profileId,
        currentVersion: 1,
      })
      .orIgnore()
      .returning(['id'])
      .execute()
    const rows: Array<{ id?: unknown }> = Array.isArray(result.raw) ? result.raw : []
    const id = rows[0]?.id
    if (typeof id !== 'string') return null
    await manager.save(
      manager.create(KnowledgeVersionEntity, {
        entryId: id,
        version: 1,
        content: entry.content,
        sourceUrl: entry.sourceUrl,
        metadata: entry.metadata,
        embedding: entry.embedding,
      }),
    )
    return id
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
