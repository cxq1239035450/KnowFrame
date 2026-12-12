/**
 * @file 视频制作流程路由
 * @description 串联脚本、镜头和剪辑页面，跨步时仅携带任务编号，返回工作室时直接打开脚本页。
 */
import { VIDEO_STUDIO_PATH, VIDEO_PRODUCTION_PATH, VIDEO_EDITING_PATH } from '@/app/navigation'

export const VIDEO_WORKFLOW = [
  { id: 'script', label: '编写脚本', path: VIDEO_STUDIO_PATH },
  { id: 'clips', label: '生成镜头', path: VIDEO_PRODUCTION_PATH },
  { id: 'edit', label: '剪辑合成', path: VIDEO_EDITING_PATH },
] as const

export type VideoWorkflowStep = (typeof VIDEO_WORKFLOW)[number]['id']

export function videoWorkflowUrl(step: VideoWorkflowStep, generationId?: string): string {
  const query = new URLSearchParams()
  if (step === 'script') query.set('tab', 'generate')
  if (generationId) query.set('generation', generationId)
  const path = VIDEO_WORKFLOW.find(item => item.id === step)?.path ?? VIDEO_STUDIO_PATH
  return query.size ? `${path}?${query.toString()}` : path
}
