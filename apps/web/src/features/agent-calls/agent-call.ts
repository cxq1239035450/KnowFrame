/**
 * @file Agent 调用记录展示规则
 * @description 把共享能力、执行状态和反馈指标转换为中文。未知指标保留原名，便于业务模块独立扩展。
 */
import { AgentCallStatus, AgentFeedbackKind, AgentOperation } from '@knowframe/shared'
import { EMPTY_VALUE } from '@/lib/format'

export const operationNames: Record<AgentOperation, string> = {
  [AgentOperation.DRAFT_VIDEO_SCRIPT]: '生成视频脚本',
  [AgentOperation.AUTHOR_VIDEO_COMPOSITION]: '编排视频合成',
  [AgentOperation.COLLECT_INTEL]: '采集热点资讯',
  [AgentOperation.COLLECT_SOCIAL_VIDEOS]: '采集爆款内容',
  [AgentOperation.INFER_AUDIENCE_PERSONA]: '分析用户画像',
  [AgentOperation.SUMMARIZE_SOCIAL_TRENDS]: '总结爆款规律',
  [AgentOperation.ANALYZE_VIDEO]: '分析视频',
  [AgentOperation.ASSESS_KNOWLEDGE_CANDIDATE]: '评估入库候选',
  [AgentOperation.ANSWER_ASSISTANT]: '助手对话',
  [AgentOperation.PROFILE_ENTERPRISE]: '生成企业画像',
  [AgentOperation.SUMMARIZE_REVIEW_LESSONS]: '整理审核经验',
  [AgentOperation.GENERATE_PRODUCT_VIEWS]: '生成产品三视图',
  [AgentOperation.GENERATE_CHARACTER_SHEET]: '生成角色设定图',
  [AgentOperation.PROPOSE_MATERIAL_NEEDS]: '规划素材需求',
  [AgentOperation.GENERATE_MATERIAL_IMAGE]: '生成素材图片',
}

export const statusTags = {
  [AgentCallStatus.RUNNING]: { label: '执行中', color: 'processing' },
  [AgentCallStatus.SUCCEEDED]: { label: '成功', color: 'success' },
  [AgentCallStatus.FAILED]: { label: '失败', color: 'error' },
}

export const feedbackNames: Record<AgentFeedbackKind, string> = {
  [AgentFeedbackKind.OUTPUT]: '产出结果',
  [AgentFeedbackKind.REVIEW]: '审核结果',
  [AgentFeedbackKind.COMPOSE]: '视频合成',
  [AgentFeedbackKind.RATING]: '作品评分',
  [AgentFeedbackKind.APPROVED]: '人工通过',
  [AgentFeedbackKind.REJECTED]: '人工驳回',
  [AgentFeedbackKind.AUTO_APPROVED]: '自动通过',
  [AgentFeedbackKind.APPLIED]: '全部采纳',
  [AgentFeedbackKind.PARTIALLY_APPLIED]: '部分采纳',
  [AgentFeedbackKind.DISMISSED]: '未采纳',
}

const metricNames = new Map(
  Object.entries({
    appliedCount: '采纳数',
    baseRevision: '原草稿版本',
    batchCount: '改稿批数',
    totalCount: '总数',
    itemCount: '有效条数',
    newItemCount: '新增条数',
    shots: '分镜数',
    selectedShots: '选定镜头数',
    citations: '提供引用数',
    citedRefs: '标注引用数',
    issues: '问题数',
    reviewAttempt: '审核轮次',
    clips: '片段数',
    durationSec: '成片时长（秒）',
    hook: '开头吸引力',
    script: '内容与脚本',
    visual: '画面与字幕',
    audio: '配音与声音',
    pacing: '节奏与时长',
  }),
)

export function formatMetric(key: string, value: number): string {
  if (key === 'partial') return value === 1 ? '保留部分结果' : '采集完整'
  return `${metricNames.get(key) ?? key} ${value}`
}

export function formatDuration(ms: number | null): string {
  if (ms === null) return EMPTY_VALUE
  if (ms < 1000) return `${ms} 毫秒`
  return `${Number((ms / 1000).toFixed(2))} 秒`
}
