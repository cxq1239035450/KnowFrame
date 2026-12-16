/**
 * @file 工作台操作面板状态
 * @description 定义工作台内操作面板的视图（脚本、视频生成五个环节）与流程步骤的对应关系，并通过上下文让画布各列打开面板；纯类型与纯函数，不渲染界面。
 */
import { createContext, useContext } from 'react'
import { PRODUCTION_STAGES, type ProductionStage } from '../production-stage'
import type { VideoWorkflowStep } from '../video-workflow'

export type CanvasPanelView = 'script' | ProductionStage

export interface CanvasPanelTarget {
  view: CanvasPanelView
}

export type OpenCanvasPanel = (target: CanvasPanelTarget) => void

export const CanvasPanelContext = createContext<OpenCanvasPanel>(() => undefined)

export function useCanvasPanel(): OpenCanvasPanel {
  return useContext(CanvasPanelContext)
}

export function isProductionStage(view: CanvasPanelView): view is ProductionStage {
  return PRODUCTION_STAGES.some(stage => stage === view)
}

/** 流程步骤在面板中的落点：视频生成默认进入审核与优化，那里可以查看生成计划并提交 */
export function panelViewForStep(step: VideoWorkflowStep): CanvasPanelView | undefined {
  switch (step) {
    case 'script':
      return 'script'
    case 'clips':
      return 'review'
    case 'edit':
    case 'publish':
      return undefined
  }
}

/** 面板顶部的两个分区，视频生成内的环节由编辑器自己的标签切换 */
export type CanvasPanelSection = 'script' | 'clips'

export function panelSection(view: CanvasPanelView): CanvasPanelSection {
  return isProductionStage(view) ? 'clips' : view
}
