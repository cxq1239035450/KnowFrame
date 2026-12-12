/**
 * @file 后台任务动态常量
 * @description 定义通知铃铛中各任务类型的中文名称、已结束任务的回看时长与每个列表的条数上限。
 */
import { TaskActivityKind } from '../enums/task-activity.enum'

export const TASK_ACTIVITY_KIND_LABELS: Record<TaskActivityKind, string> = {
  [TaskActivityKind.INTEL_COLLECTION]: '情报采集',
  [TaskActivityKind.TREND_SUMMARY]: '爆款规律总结',
  [TaskActivityKind.AUDIENCE_PERSONA]: '用户画像推断',
  [TaskActivityKind.VIDEO_ANALYSIS]: '视频分析',
  [TaskActivityKind.VIDEO_SCRIPT]: '视频脚本',
  [TaskActivityKind.VIDEO_RENDER]: '视频渲染',
  [TaskActivityKind.VIDEO_PUBLICATION]: '视频发布',
  [TaskActivityKind.KNOWLEDGE_ASSESSMENT]: '入库评估',
}

/** 已结束的任务只回看这么多小时 */
export const TASK_ACTIVITY_RECENT_HOURS = 72

/** 运行中与已结束列表各自最多返回的条数 */
export const TASK_ACTIVITY_LIMIT = 50
