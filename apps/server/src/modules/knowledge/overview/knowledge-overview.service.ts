/**
 * @file 知识库概览服务
 * @description 为首页看板与首页助手统计知识库数据：知识条目数、各状态的入库候选数、待审批候选的双审一致性分布（一致高分推荐、一致低分驳回、双审分歧/异常、常规待审）、最近的审批结论、近 7 天新增知识版本趋势，供首页助手诊断分歧与建议审批的只读候选快照，以及顶部通知铃铛的入库评估任务动态。由 KnowledgeModule 导出给首页模块。
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In, IsNull, MoreThanOrEqual, Not, Repository } from 'typeorm'
import {
  type DashboardOverview,
  KnowledgeCandidateStatus,
  type TaskActivityGroup,
} from '@knowframe/shared'
import { countByDay, type DayRange } from '@utils/day-range.util'
import { groupTaskActivities } from '@utils/task-activity.util'
import { KnowledgeCandidateEntity } from '../entities/knowledge-candidate.entity'
import { KnowledgeEntryEntity } from '../entities/knowledge-entry.entity'
import { KnowledgeVersionEntity } from '../entities/knowledge-version.entity'
import {
  type KnowledgeAssistantSnapshot,
  toAssistantPendingSnapshot,
  toKnowledgeOverview,
} from './knowledge-overview'
import { candidateTask } from './knowledge-task-activities'

const SNAPSHOT_PENDING_LIMIT = 15

@Injectable()
export class KnowledgeOverviewService {
  constructor(
    @InjectRepository(KnowledgeEntryEntity)
    private readonly entryRepository: Repository<KnowledgeEntryEntity>,
    @InjectRepository(KnowledgeVersionEntity)
    private readonly versionRepository: Repository<KnowledgeVersionEntity>,
    @InjectRepository(KnowledgeCandidateEntity)
    private readonly candidateRepository: Repository<KnowledgeCandidateEntity>,
  ) {}

  async overview(range: DayRange, activityLimit: number): Promise<DashboardOverview> {
    const [
      entryCount,
      pendingCandidates,
      assessingCount,
      failedCount,
      recentDecisions,
      versionTrend,
    ] = await Promise.all([
      this.entryRepository.count(),
      this.candidateRepository.find({
        select: {
          id: true,
          title: true,
          source: true,
          kind: true,
          assessment: true,
          scorecard: true,
        },
        where: { status: KnowledgeCandidateStatus.PENDING },
        order: { createdAt: 'ASC', id: 'ASC' },
      }),
      this.candidateRepository.count({ where: { status: KnowledgeCandidateStatus.ASSESSING } }),
      this.candidateRepository.count({ where: { status: KnowledgeCandidateStatus.FAILED } }),
      this.candidateRepository.find({
        select: { id: true, title: true, decision: true, decidedAt: true },
        where: { decidedAt: Not(IsNull()) },
        order: { decidedAt: 'DESC', id: 'DESC' },
        take: activityLimit,
      }),
      countByDay(this.versionRepository.createQueryBuilder('t'), 't.createdAt', range),
    ])
    return toKnowledgeOverview({
      entryCount,
      pendingCount: pendingCandidates.length,
      assessingCount,
      failedCount,
      pendingCandidates,
      recentDecisions,
      versionTrend,
    })
  }

  /** 只读：返回待审批候选的双审对比摘要，供首页助手识别分歧或建议一键审批高置信一致项 */
  async assistantSnapshot(): Promise<KnowledgeAssistantSnapshot> {
    const rows = await this.candidateRepository.find({
      select: {
        id: true,
        title: true,
        source: true,
        kind: true,
        assessment: true,
        scorecard: true,
      },
      where: { status: KnowledgeCandidateStatus.PENDING },
      order: { createdAt: 'ASC', id: 'ASC' },
      take: SNAPSHOT_PENDING_LIMIT,
    })
    return {
      pendingCandidates: rows.map(toAssistantPendingSnapshot),
    }
  }

  /** 只读：评估中与 since 之后评估结束（待审批或评估失败）的入库候选，供顶部通知铃铛 */
  async taskActivities(since: Date, limit: number): Promise<TaskActivityGroup> {
    const rows = await this.candidateRepository.find({
      select: {
        id: true,
        title: true,
        status: true,
        assessment: true,
        assessError: true,
        assessAttempt: true,
        createdAt: true,
        updatedAt: true,
      },
      where: [
        { status: KnowledgeCandidateStatus.ASSESSING },
        {
          status: In([KnowledgeCandidateStatus.PENDING, KnowledgeCandidateStatus.FAILED]),
          updatedAt: MoreThanOrEqual(since),
        },
      ],
      order: { updatedAt: 'DESC', id: 'DESC' },
      take: limit * 2,
    })
    return groupTaskActivities(
      rows.flatMap(row => candidateTask(row) ?? []),
      limit,
    )
  }
}
