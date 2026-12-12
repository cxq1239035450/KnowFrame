/**
 * @file 后台任务动态服务
 * @description 并行读取情报中心、知识库与视频模块概览服务提供的任务动态（运行中 + 最近 TASK_ACTIVITY_RECENT_HOURS 小时内结束），合并、去重、排序后返回给顶部通知铃铛。只读；已读状态由前端自己保存。
 */
import { Injectable } from '@nestjs/common'
import {
  TASK_ACTIVITY_LIMIT,
  TASK_ACTIVITY_RECENT_HOURS,
  type TaskActivityFeed,
} from '@knowframe/shared'
import { IntelOverviewService } from '@modules/intel/overview/intel-overview.service'
import { KnowledgeOverviewService } from '@modules/knowledge/overview/knowledge-overview.service'
import { VideoOverviewService } from '@modules/video/overview/video-overview.service'
import { groupTaskActivities } from '@utils/task-activity.util'

const HOUR_MS = 60 * 60 * 1000

@Injectable()
export class TaskActivityService {
  constructor(
    private readonly intelOverview: IntelOverviewService,
    private readonly knowledgeOverview: KnowledgeOverviewService,
    private readonly videoOverview: VideoOverviewService,
  ) {}

  async feed(now = new Date()): Promise<TaskActivityFeed> {
    const since = new Date(now.getTime() - TASK_ACTIVITY_RECENT_HOURS * HOUR_MS)
    const parts = await Promise.all([
      this.intelOverview.taskActivities(since, TASK_ACTIVITY_LIMIT),
      this.knowledgeOverview.taskActivities(since, TASK_ACTIVITY_LIMIT),
      this.videoOverview.taskActivities(since, TASK_ACTIVITY_LIMIT),
    ])
    return {
      ...groupTaskActivities(
        parts.flatMap(part => [...part.running, ...part.finished]),
        TASK_ACTIVITY_LIMIT,
      ),
      generatedAt: now.toISOString(),
    }
  }
}
