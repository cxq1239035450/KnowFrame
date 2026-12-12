/**
 * @file 知识库任务动态
 * @description 把入库候选的 Agent 评估转换为通知铃铛的任务动态（纯函数）：评估中、评估完成待人工审批（附建议与分数）或评估失败；已人工审批的候选不再算任务。
 */
import {
  AppSection,
  type KnowledgeAssessment,
  KnowledgeAssessmentRecommendation,
  KnowledgeCandidateStatus,
  type TaskActivity,
  TaskActivityKind,
  TaskActivityState,
} from '@knowframe/shared'
import { excerpt, toTaskActivity } from '@utils/task-activity.util'

export interface CandidateTaskRow {
  id: string
  title: string
  status: KnowledgeCandidateStatus
  assessment: KnowledgeAssessment | null
  assessError: string | null
  assessAttempt: number
  createdAt: Date
  updatedAt: Date
}

const NAME_CHARS = 30
const ERROR_CHARS = 60

function assessedText(assessment: KnowledgeAssessment | null): string {
  if (!assessment) return '评估完成，待人工审批'
  const advice =
    assessment.recommendation === KnowledgeAssessmentRecommendation.ACCEPT ? '建议通过' : '建议驳回'
  return `${advice}（${assessment.score} 分），待人工审批`
}

export function candidateTask(row: CandidateTaskRow): TaskActivity | null {
  let state: TaskActivityState
  let status: string
  switch (row.status) {
    case KnowledgeCandidateStatus.ASSESSING:
      state = TaskActivityState.RUNNING
      status = 'Agent 评估中'
      break
    case KnowledgeCandidateStatus.PENDING:
      state = TaskActivityState.SUCCEEDED
      status = assessedText(row.assessment)
      break
    case KnowledgeCandidateStatus.FAILED:
      state = TaskActivityState.FAILED
      status = `评估失败：${excerpt(row.assessError || '未知原因', ERROR_CHARS)}`
      break
    default:
      return null
  }
  return toTaskActivity({
    key: `${TaskActivityKind.KNOWLEDGE_ASSESSMENT}-${row.id}-${row.assessAttempt}`,
    kind: TaskActivityKind.KNOWLEDGE_ASSESSMENT,
    state,
    section: AppSection.KNOWLEDGE_APPROVALS,
    targetId: row.id,
    title: '入库评估',
    description: `${excerpt(row.title, NAME_CHARS)} · ${status}`,
    startedAt: row.createdAt,
    updatedAt: row.updatedAt,
  })
}
