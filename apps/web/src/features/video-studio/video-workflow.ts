/**
 * @file 视频创作流程
 * @description 串联脚本创作、视频生成、视频剪辑、成片与发布四个页面：生成各步骤地址（只携带任务编号），并由生成任务字段推导每一步已完成、可进入或还缺什么；纯函数，不发请求。
 */
import { VideoGenerationStatus, type VideoGeneration } from '@knowframe/shared'
import {
  VIDEO_EDITING_PATH,
  VIDEO_PRODUCTION_PATH,
  VIDEO_PUBLISHING_PATH,
  VIDEO_STUDIO_PATH,
} from '@/app/navigation'
import { hasGeneratedScript } from './generation-status'

export const VIDEO_WORKFLOW = [
  { id: 'script', label: '脚本创作', path: VIDEO_STUDIO_PATH },
  { id: 'clips', label: '视频生成', path: VIDEO_PRODUCTION_PATH },
  { id: 'edit', label: '视频剪辑', path: VIDEO_EDITING_PATH },
  { id: 'publish', label: '成片与发布', path: VIDEO_PUBLISHING_PATH },
] as const

export type VideoWorkflowStep = (typeof VIDEO_WORKFLOW)[number]['id']

/** 全部任务列表在脚本创作页的抽屉中，其他页面切换任务时打开它 */
export const TASK_PICKER_URL = `${VIDEO_STUDIO_PATH}?tasks=1`

export function videoWorkflowUrl(step: VideoWorkflowStep, generationId?: string): string {
  const query = new URLSearchParams()
  if (step === 'publish') query.set('tab', 'videos')
  if (generationId) query.set('generation', generationId)
  const path = VIDEO_WORKFLOW.find(item => item.id === step)?.path ?? VIDEO_STUDIO_PATH
  return query.size ? `${path}?${query.toString()}` : path
}

/** 成片与发布页的发布记录，按成片筛选并保留来源任务 */
export function publicationsUrl(renderId: string, generationId?: string | null): string {
  const query = new URLSearchParams({ tab: 'publish', publishRender: renderId })
  if (generationId) query.set('generation', generationId)
  return `${VIDEO_PUBLISHING_PATH}?${query.toString()}`
}

export type WorkflowProgress = Pick<
  VideoGeneration,
  'id' | 'status' | 'script' | 'videoPrompt' | 'edit' | 'renderId'
>

export type WorkflowStepState = 'current' | 'done' | 'todo' | 'blocked'

export interface WorkflowStepView {
  id: VideoWorkflowStep
  label: string
  state: WorkflowStepState
  /** 该步骤的成果已经存在（当前步骤也可能已完成） */
  done: boolean
  /** 可以点击跳转时的地址 */
  url?: string
  /** 不能进入时还缺什么 */
  reason?: string
}

const CLIPS_DONE_STATUSES: readonly VideoGenerationStatus[] = [
  VideoGenerationStatus.CLIPS_READY,
  VideoGenerationStatus.COMPOSING,
  VideoGenerationStatus.RENDERED,
]

function stepDone(step: VideoWorkflowStep, task: WorkflowProgress, published: boolean): boolean {
  switch (step) {
    case 'script':
      return hasGeneratedScript(task)
    case 'clips':
      return Boolean(task.edit || task.renderId) || CLIPS_DONE_STATUSES.includes(task.status)
    case 'edit':
      return Boolean(task.renderId)
    case 'publish':
      return published
  }
}

const MISSING: Record<Exclude<VideoWorkflowStep, 'script'>, string> = {
  clips: '需要先完成脚本',
  edit: '需要先生成镜头',
  publish: '需要先合成成片',
}

/**
 * 每一步的展示状态：当前页为 current；成果已存在为 done；前一步的成果已存在为 todo（可以进入）；
 * 否则为 blocked 并说明缺少什么。没有任务时只能进入脚本创作。
 */
export function workflowSteps(
  current: VideoWorkflowStep,
  task?: WorkflowProgress,
  published = false,
): WorkflowStepView[] {
  return VIDEO_WORKFLOW.map(({ id, label }, index) => {
    const done = task ? stepDone(id, task, published) : false
    if (id === current) return { id, label, state: 'current', done }
    if (!task) {
      return id === 'script'
        ? { id, label, state: 'todo', done, url: videoWorkflowUrl('script') }
        : { id, label, state: 'blocked', done, reason: '请先选择或新建一个任务' }
    }
    const previous = VIDEO_WORKFLOW[index - 1]
    const reachable = !previous || stepDone(previous.id, task, published)
    const url = videoWorkflowUrl(id, task.id)
    if (done) return { id, label, state: 'done', done, url }
    if (reachable) return { id, label, state: 'todo', done, url }
    return { id, label, state: 'blocked', done, reason: id === 'script' ? undefined : MISSING[id] }
  })
}
