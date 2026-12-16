/**
 * @file 工作台交互与血缘高亮上下文
 * @description 通过上下文在画布四列、右侧 400px 检视器与连线层之间共享高频交互动作：选中脚本或分段进入右侧非阻塞检视器（或按需展开宽弹窗）、带着预填问题切换到创作助手页签、悬停参考图触发跨列血缘高亮、原地提交双审与直接打开轻量生成计划弹窗。
 */
import { createContext, useContext } from 'react'
import type { SuggestionTracking } from '../review-suggestion-status'

export interface DraggedReferencePayload {
  imageId: string
  code: string
  name: string
  isAiGenerated: boolean
}

export interface CanvasEditActions {
  /** 打开右侧检视器并定位到脚本属性 */
  editScript: () => void
  /** 打开右侧检视器并定位到指定分段（可选定位到具体镜头） */
  editSegment: (key: string, focusShotIndex?: number) => void
  /** 打开宽屏分段弹窗精修（保留给需要双栏大视野的场景） */
  openSegmentModal?: (key: string) => void
  /** 切换到右侧检视器的创作助手页签并填入预填问题 */
  askCopilot: (seed?: string) => void
  /** 当前悬停中的参考图 ID，用于跨列高亮关联分镜与贝塞尔连线 */
  hoveredAssetId?: string
  setHoveredAssetId?: (imageId: string | undefined) => void
  /** 当前正在拖拽的参考图，用于在分镜卡上提示可拖放绑定 */
  draggingAsset?: DraggedReferencePayload
  setDraggingAsset?: (asset: DraggedReferencePayload | undefined) => void
  /** 审核建议跟踪状态，供分镜卡右上角贴身批注徽章读写 */
  reviewTracking?: SuggestionTracking
  /** 原地触发生成前双审 */
  submitReview?: () => void
  reviewSubmitting?: boolean
  reviewBlockReason?: string
  /** 原地打开轻量生成计划确认弹窗 */
  openClipPlan?: () => void
  planBlockReason?: string
}

const noop = (): void => undefined

export const CanvasEditContext = createContext<CanvasEditActions>({
  editScript: noop,
  editSegment: noop,
  askCopilot: noop,
})

export function useCanvasEdit(): CanvasEditActions {
  return useContext(CanvasEditContext)
}
