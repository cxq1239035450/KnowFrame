/**
 * @file 入库候选提交服务
 * @description 供情报、视频、企业画像模块提交待入库内容（对外导出，含归属企业）：在当前企业内按幂等键去重，已在本企业入库的内容不再提交；新候选先落库为 assessing，提交后再向 knowledge 队列下发 Agent 评估任务。不负责评估与审批。
 */
import { InjectQueue } from '@nestjs/bullmq'
import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { In, Repository } from 'typeorm'
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity'
import {
  KnowledgeCandidateStatus,
  type KnowledgeCandidateSource,
  type KnowledgeEntryKind,
  type Scorecard,
} from '@knowframe/shared'
import { workspaceJob } from '@common/workspace/workspace-job'
import { workspaceProfileId } from '@common/workspace/workspace-owner'
import { JobName, QueueName } from '@enums/queue.enum'
import { KnowledgeCandidateEntity } from '../entities/knowledge-candidate.entity'
import { KnowledgeEntryEntity } from '../entities/knowledge-entry.entity'
import { scopeToProfile } from '../knowledge-profile-scope'
import type { KnowledgeAssessJobData } from '../knowledge.types'

// 提交方需要用与入库时相同的幂等键，从公开的提交服务导出，提交方不必引用入库服务的内部文件
export { sourceKeyOfIntel } from '../ingest/knowledge-ingest.service'

export interface SubmitKnowledgeCandidateInput {
  source: KnowledgeCandidateSource
  /** 来源对象 id：情报资料 id 或视频分析 id */
  sourceRef: string
  /** 写入知识库时使用的幂等键，如 intel:<内容哈希>、video-analysis:<分析 id> */
  sourceKey: string
  kind: KnowledgeEntryKind
  title: string
  content: string
  sourceUrl: string | null
  category: string | null
  /** 归属企业画像 id；新候选在提交时固定当前工作空间，禁止写入其他企业。 */
  profileId: string | null
  /** 写入知识版本的元数据 */
  metadata: Record<string, unknown>
  scorecard: Scorecard | null
}

export interface SubmitKnowledgeCandidatesResult {
  /** 本次新建的候选数 */
  created: number
  /** 各幂等键对应的候选 id；已在知识库中且没有候选的内容不在其中 */
  candidateIds: Map<string, string>
}

export const assessJobId = (candidateId: string, attempt: number): string =>
  `${candidateId}-assess-${attempt}`

@Injectable()
export class KnowledgeCandidateService {
  private readonly logger = new Logger(KnowledgeCandidateService.name)

  constructor(
    @InjectRepository(KnowledgeCandidateEntity)
    private readonly candidateRepository: Repository<KnowledgeCandidateEntity>,
    @InjectRepository(KnowledgeEntryEntity)
    private readonly entryRepository: Repository<KnowledgeEntryEntity>,
    @InjectQueue(QueueName.KNOWLEDGE)
    private readonly queue: Queue<KnowledgeAssessJobData>,
  ) {}

  /** 提交待入库内容；重复提交同一幂等键不会产生新候选，也不会覆盖已有候选 */
  async submit(inputs: SubmitKnowledgeCandidateInput[]): Promise<SubmitKnowledgeCandidatesResult> {
    // 先校验所有来源，再去重，避免同键的另一企业数据被忽略或覆盖。
    const owned = inputs.map(input => ({
      ...input,
      profileId: workspaceProfileId(input.profileId),
    }))
    const unique = [...new Map(owned.map(input => [input.sourceKey, input])).values()]
    if (unique.length === 0) return { created: 0, candidateIds: new Map() }
    const keys = unique.map(input => input.sourceKey)

    const ingested = await this.entryRepository.find({
      where: scopeToProfile<KnowledgeEntryEntity>({ sourceKey: In(keys) }),
      select: { sourceKey: true },
    })
    const ingestedKeys = new Set(ingested.map(entry => entry.sourceKey))
    const fresh = unique.filter(input => !ingestedKeys.has(input.sourceKey))

    let insertedIds: string[] = []
    if (fresh.length > 0) {
      const result = await this.candidateRepository
        .createQueryBuilder()
        .insert()
        .into(KnowledgeCandidateEntity)
        .values(
          fresh.map(
            input =>
              // jsonb 列的 Record<string, unknown> 无法满足 TypeORM 的深层 Partial 类型
              ({
                ...input,
                status: KnowledgeCandidateStatus.ASSESSING,
                assessAttempt: 1,
              }) as QueryDeepPartialEntity<KnowledgeCandidateEntity>,
          ),
        )
        // 并发提交同一内容时由唯一索引兜底
        .orIgnore()
        .returning(['id'])
        .execute()
      insertedIds = (result.raw as Array<{ id: string }>).map(row => row.id)
    }

    // 候选已提交，再下发评估任务；下发失败时候选停留在 assessing，可通过重新评估恢复
    for (const id of insertedIds) {
      await this.queue.add(
        JobName.KNOWLEDGE_ASSESS,
        workspaceJob({ candidateId: id, attempt: 1 }),
        { jobId: assessJobId(id, 1) },
      )
    }

    const rows = await this.candidateRepository.find({
      where: scopeToProfile<KnowledgeCandidateEntity>({ sourceKey: In(keys) }),
      select: { id: true, sourceKey: true },
    })
    this.logger.log({ msg: '入库候选已提交', received: inputs.length, created: insertedIds.length })
    return {
      created: insertedIds.length,
      candidateIds: new Map(rows.map(row => [row.sourceKey, row.id])),
    }
  }
}
