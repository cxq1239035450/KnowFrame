/**
 * @file 视频创作流程跳转
 * @description 组件需要进入脚本创作、视频生成、视频剪辑或成片与发布时统一调用 useWorkflowNavigate：默认按地址跳转到对应页面；生成工作台通过上下文接管，只在工作台内打开脚本与视频生成面板，其他步骤走独立页面。
 */
import { createContext, useContext } from 'react'
import { useNavigate } from 'react-router'
import { publicationsUrl, videoWorkflowUrl, type VideoWorkflowStep } from './video-workflow'

export interface WorkflowTarget {
  step: VideoWorkflowStep
  generationId?: string
  /** 进入成片与发布时定位到这条成片的发布记录 */
  renderId?: string
}

export type WorkflowNavigate = (target: WorkflowTarget) => void

export const WorkflowNavigationContext = createContext<WorkflowNavigate | undefined>(undefined)

export function workflowTargetUrl({ step, generationId, renderId }: WorkflowTarget): string {
  return step === 'publish' && renderId
    ? publicationsUrl(renderId, generationId)
    : videoWorkflowUrl(step, generationId)
}

export function useWorkflowNavigate(): WorkflowNavigate {
  const override = useContext(WorkflowNavigationContext)
  const navigate = useNavigate()
  return override ?? (target => void navigate(workflowTargetUrl(target)))
}
