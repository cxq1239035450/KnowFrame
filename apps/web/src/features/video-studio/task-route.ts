/**
 * @file 视频任务续作入口
 * @description 根据正在执行或失败的步骤优先定位处理页面，并给出脚本创作页、视频剪辑页唯一主按钮（下一步）的名称、目标与不可用原因。历史成片可独立预览，不把旧结果当作新脚本的最新进度；跳转只换页，不提交任何生成。
 */
import {
  VideoContentTemplate,
  VideoGenerationStage,
  VideoGenerationStatus,
  type VideoGeneration,
} from '@knowframe/shared'
import type { VideoWorkflowStep } from './video-workflow'
import { hasGeneratedScript } from './generation-status'

type Task = Pick<
  VideoGeneration,
  | 'status'
  | 'failedStage'
  | 'running'
  | 'interrupted'
  | 'edit'
  | 'renderId'
  | 'script'
  | 'videoPrompt'
  | 'productViewsConfirmed'
  | 'productionReviewCurrent'
>
interface TaskRoute {
  step: VideoWorkflowStep
  label: string
}

export function taskRoute(task: Task): TaskRoute {
  const { status, failedStage, running, interrupted } = task
  if (status === VideoGenerationStatus.COMPOSING || failedStage === VideoGenerationStage.COMPOSE) {
    return { step: 'edit', label: running ? '合成进度' : '重试合成' }
  }
  if (status === VideoGenerationStatus.SCRIPTING || failedStage === VideoGenerationStage.SCRIPT) {
    return {
      step: 'script',
      label: running
        ? '脚本进度'
        : interrupted || failedStage === VideoGenerationStage.SCRIPT
          ? '检查脚本'
          : '查看脚本',
    }
  }
  if (status === VideoGenerationStatus.RENDERING || failedStage === VideoGenerationStage.VIDEO) {
    return { step: 'clips', label: running ? '镜头进度' : '检查镜头' }
  }
  if (status === VideoGenerationStatus.RENDERED && task.renderId)
    return { step: 'edit', label: '预览成片' }
  if (status === VideoGenerationStatus.CLIPS_READY && task.edit)
    return { step: 'edit', label: '继续剪辑' }
  if (!hasGeneratedScript(task))
    return { step: 'script', label: interrupted ? '检查脚本' : '查看脚本' }
  return {
    step: 'clips',
    label: !task.productViewsConfirmed
      ? '准备素材'
      : task.productionReviewCurrent
        ? '生成镜头'
        : '编辑分镜',
  }
}

/** 从脚本进入视频生成时固定按钮名称，避免把跨页跳转误解为立即提交。 */
export function scriptNextLabel(
  task: Pick<VideoGeneration, 'status' | 'failedStage' | 'running'>,
): string {
  if (
    task.status === VideoGenerationStatus.RENDERING ||
    task.failedStage === VideoGenerationStage.VIDEO
  )
    return task.running ? '查看生成进度' : '检查失败片段'
  return '进入视频生成'
}

/** 页面唯一的主按钮：step 为跳转目标，disabled 时 reason 说明还差什么 */
export interface NextAction {
  label: string
  step?: VideoWorkflowStep
  disabled?: boolean
  reason?: string
}

export function scriptNextAction(
  task: Pick<VideoGeneration, 'status' | 'failedStage' | 'running' | 'script' | 'videoPrompt'>,
): NextAction {
  if (
    task.running &&
    (task.status === VideoGenerationStatus.SCRIPTING ||
      task.status === VideoGenerationStatus.PENDING)
  )
    return { label: '脚本生成中…', disabled: true, reason: '脚本完成后可以进入视频生成' }
  if (!hasGeneratedScript(task))
    return { label: '进入视频生成', disabled: true, reason: '脚本完成后可以进入视频生成' }
  return { label: scriptNextLabel(task), step: 'clips' }
}

/** 进入视频生成前的说明，放在问号提示中 */
export function scriptNextHint(
  g: Pick<VideoGeneration, 'productionReviewCurrent' | 'productViewsConfirmed' | 'contentTemplate'>,
): string {
  const step = g.productionReviewCurrent
    ? '生成前审核已完成，可以核对生成计划。'
    : g.productViewsConfirmed
      ? g.contentTemplate === VideoContentTemplate.FREE
        ? '下一步确认参考图，再核对分镜和生成设置。'
        : '产品图已确认，下一步核对分镜和生成设置。'
      : '下一步确认产品三视图，再核对分镜。'
  return `${step}进入页面不会提交付费生成。`
}

export function editingNextAction(
  task: Pick<VideoGeneration, 'status' | 'running' | 'renderId'>,
): NextAction {
  if (task.running && task.status === VideoGenerationStatus.COMPOSING)
    return { label: '合成中…', disabled: true, reason: '合成完成后可以查看成片与发布' }
  if (!task.renderId)
    return { label: '查看成片与发布', disabled: true, reason: '合成成片后可以查看与发布' }
  return { label: '查看成片与发布', step: 'publish' }
}

export function taskTitle(task: Pick<VideoGeneration, 'title' | 'inputText'>): string {
  return task.title?.trim() || task.inputText?.trim().slice(0, 60) || '未命名任务'
}
