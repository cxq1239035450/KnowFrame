/**
 * @file 视频任务动态
 * @description 把视频生成（脚本编写与 Bot 校验、渲染）、视频分析（分析与 Bot 校验）与发布记录转换为通知铃铛的任务动态（纯函数）。生成任务按当前状态归入脚本或渲染任务，key 带执行次数，重新生成或重新渲染算新任务。
 */
import {
  AppSection,
  BotReviewStatus,
  PUBLISH_PLACEMENTS,
  type PublishPlacement,
  type TaskActivity,
  TaskActivityKind,
  TaskActivityState,
  VideoAnalysisStatus,
  VideoGenerationStage,
  VideoGenerationStatus,
  VideoPublicationStatus,
} from '@knowframe/shared'
import { excerpt, toTaskActivity } from '@utils/task-activity.util'

export interface GenerationTaskRow {
  id: string
  title: string | null
  inputText: string | null
  status: VideoGenerationStatus
  failedStage: VideoGenerationStage | null
  error: string | null
  attempt: number
  scriptReviewStatus: BotReviewStatus | null
  createdAt: Date
  updatedAt: Date
}

export interface AnalysisTaskRow {
  id: string
  title: string
  status: VideoAnalysisStatus
  error: string | null
  attempt: number
  reviewStatus: BotReviewStatus | null
  createdAt: Date
  updatedAt: Date
}

export interface PublicationTaskRow {
  id: string
  renderId: string
  title: string | null
  placement: PublishPlacement
  status: VideoPublicationStatus
  error: string | null
  attempt: number
  publishedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

const NAME_CHARS = 30
const ERROR_CHARS = 60
const PLACEMENT_LABELS = new Map(PUBLISH_PLACEMENTS.map(item => [item.id, item.label]))

const failure = (error: string | null): string =>
  `失败：${excerpt(error || '未知原因', ERROR_CHARS)}`

export const isReviewActive = (status: BotReviewStatus | null): boolean =>
  status === BotReviewStatus.PENDING || status === BotReviewStatus.RUNNING

function generationPhase(row: GenerationTaskRow): {
  kind: TaskActivityKind
  state: TaskActivityState
  status: string
} {
  const script = TaskActivityKind.VIDEO_SCRIPT
  const render = TaskActivityKind.VIDEO_RENDER
  switch (row.status) {
    case VideoGenerationStatus.PENDING:
    case VideoGenerationStatus.SCRIPTING:
      return { kind: script, state: TaskActivityState.RUNNING, status: '编写脚本中' }
    case VideoGenerationStatus.SCRIPTED:
      return isReviewActive(row.scriptReviewStatus)
        ? { kind: script, state: TaskActivityState.RUNNING, status: 'Bot 校验脚本中' }
        : { kind: script, state: TaskActivityState.SUCCEEDED, status: '脚本已完成，可继续制作镜头' }
    case VideoGenerationStatus.CLIPS_READY:
      return { kind: render, state: TaskActivityState.SUCCEEDED, status: '镜头已就绪，可以剪辑' }
    case VideoGenerationStatus.COMPOSING:
      return { kind: render, state: TaskActivityState.RUNNING, status: '合成中' }
    case VideoGenerationStatus.RENDERING:
      return { kind: render, state: TaskActivityState.RUNNING, status: '渲染中' }
    case VideoGenerationStatus.RENDERED:
      return { kind: render, state: TaskActivityState.SUCCEEDED, status: '成片已完成' }
    case VideoGenerationStatus.FAILED:
      return {
        kind:
          row.failedStage === VideoGenerationStage.VIDEO ||
          row.failedStage === VideoGenerationStage.COMPOSE
            ? render
            : script,
        state: TaskActivityState.FAILED,
        status: failure(row.error),
      }
  }
}

export function generationTask(row: GenerationTaskRow): TaskActivity {
  const { kind, state, status } = generationPhase(row)
  const name = row.title || (row.inputText ? excerpt(row.inputText, NAME_CHARS) : '') || '未命名'
  return toTaskActivity({
    key: `${kind}-${row.id}-${row.attempt}`,
    kind,
    state,
    section: AppSection.VIDEO_STUDIO,
    targetId: row.id,
    title: kind === TaskActivityKind.VIDEO_RENDER ? '视频渲染' : '视频脚本',
    description: `${name} · ${status}`,
    startedAt: row.createdAt,
    updatedAt: row.updatedAt,
  })
}

export function analysisTask(row: AnalysisTaskRow): TaskActivity {
  const running =
    row.status === VideoAnalysisStatus.PENDING ||
    row.status === VideoAnalysisStatus.ANALYZING ||
    (row.status === VideoAnalysisStatus.ANALYZED && isReviewActive(row.reviewStatus))
  const state = running
    ? TaskActivityState.RUNNING
    : row.status === VideoAnalysisStatus.ANALYZED
      ? TaskActivityState.SUCCEEDED
      : TaskActivityState.FAILED
  const status =
    state === TaskActivityState.FAILED
      ? failure(row.error)
      : state === TaskActivityState.SUCCEEDED
        ? '分析完成'
        : row.status === VideoAnalysisStatus.ANALYZED
          ? 'Bot 校验中'
          : '分析中'
  return toTaskActivity({
    key: `${TaskActivityKind.VIDEO_ANALYSIS}-${row.id}-${row.attempt}`,
    kind: TaskActivityKind.VIDEO_ANALYSIS,
    state,
    section: AppSection.VIDEO_ANALYSIS,
    targetId: row.id,
    title: '视频分析',
    description: `${excerpt(row.title, NAME_CHARS)} · ${status}`,
    startedAt: row.createdAt,
    updatedAt: row.updatedAt,
  })
}

/** 详情链接按成片筛选发布记录，所以 targetId 用成片 id；结束时间优先取发布时间（数据同步会刷新 updatedAt） */
export function publicationTask(row: PublicationTaskRow): TaskActivity {
  const state =
    row.status === VideoPublicationStatus.PUBLISHING
      ? TaskActivityState.RUNNING
      : row.status === VideoPublicationStatus.PUBLISHED
        ? TaskActivityState.SUCCEEDED
        : TaskActivityState.FAILED
  const status =
    state === TaskActivityState.RUNNING
      ? '发布中'
      : state === TaskActivityState.SUCCEEDED
        ? '已发布'
        : failure(row.error)
  return toTaskActivity({
    key: `${TaskActivityKind.VIDEO_PUBLICATION}-${row.id}-${row.attempt}`,
    kind: TaskActivityKind.VIDEO_PUBLICATION,
    state,
    section: AppSection.VIDEO_STUDIO,
    targetId: row.renderId,
    title: `发布到 ${PLACEMENT_LABELS.get(row.placement) ?? row.placement}`,
    description: `${row.title ? excerpt(row.title, NAME_CHARS) : '未命名成片'} · ${status}`,
    startedAt: row.createdAt,
    updatedAt:
      state === TaskActivityState.SUCCEEDED ? (row.publishedAt ?? row.updatedAt) : row.updatedAt,
  })
}
