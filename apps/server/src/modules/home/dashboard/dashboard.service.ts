/**
 * @file 首页看板服务
 * @description 按用户时区计算近 7 天的日期范围，并行读取当前企业的情报中心、知识库与视频模块概览并合并为首页看板；同时为首页助手组装只读的可执行上下文快照（启用的行业配置、待重跑校验的批次、待审批候选的双审对比结果）。
 */
import { Injectable } from '@nestjs/common'
import { type Dashboard, DASHBOARD_ACTIVITY_LIMIT, DASHBOARD_TREND_DAYS } from '@knowframe/shared'
import type { IntelAssistantSnapshot } from '@modules/intel/overview/intel-overview'
import { IntelOverviewService } from '@modules/intel/overview/intel-overview.service'
import type { KnowledgeAssistantSnapshot } from '@modules/knowledge/overview/knowledge-overview'
import { KnowledgeOverviewService } from '@modules/knowledge/overview/knowledge-overview.service'
import { VideoOverviewService } from '@modules/video/overview/video-overview.service'
import { recentDays } from '@utils/day-range.util'
import { DASHBOARD_MODULE_ACTIVITY_LIMIT } from '../home.constants'
import { mergeOverviews } from './merge-overviews'

export interface AssistantActionSnapshot
  extends IntelAssistantSnapshot, KnowledgeAssistantSnapshot {}

export const EMPTY_ASSISTANT_SNAPSHOT: AssistantActionSnapshot = {
  topics: [],
  retryableCollections: [],
  pendingCandidates: [],
}

@Injectable()
export class DashboardService {
  constructor(
    private readonly intelOverview: IntelOverviewService,
    private readonly knowledgeOverview: KnowledgeOverviewService,
    private readonly videoOverview: VideoOverviewService,
  ) {}

  async get(timeZone: string, now = new Date()): Promise<Dashboard> {
    const range = recentDays(now, timeZone, DASHBOARD_TREND_DAYS)
    const parts = await Promise.all([
      this.intelOverview.overview(range, DASHBOARD_MODULE_ACTIVITY_LIMIT),
      this.knowledgeOverview.overview(range, DASHBOARD_MODULE_ACTIVITY_LIMIT),
      this.videoOverview.overview(range, DASHBOARD_MODULE_ACTIVITY_LIMIT),
    ])
    return {
      ...mergeOverviews(parts, DASHBOARD_ACTIVITY_LIMIT),
      timeZone,
      generatedAt: now.toISOString(),
    }
  }

  /** 并行读取首页看板与供助手生成操作建议的只读快照 */
  async getAssistantSnapshot(): Promise<AssistantActionSnapshot> {
    const [intel, knowledge] = await Promise.all([
      this.intelOverview.assistantSnapshot(),
      this.knowledgeOverview.assistantSnapshot(),
    ])
    return {
      topics: intel.topics,
      retryableCollections: intel.retryableCollections,
      pendingCandidates: knowledge.pendingCandidates,
    }
  }
}
