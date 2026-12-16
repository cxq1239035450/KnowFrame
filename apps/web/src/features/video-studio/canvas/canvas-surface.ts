/**
 * @file 视频生成画布上下文
 * @description 区分工作台与独立生产页，向分段、时间轴和生成计划提供本地参考关联和设置入口。
 */
import { createContext, useContext } from 'react'
import type { CanvasSegment } from './canvas-segments'
import type { VideoBinding } from './video-binding'
export interface CanvasSurface {
  bindings: ReadonlyMap<string, VideoBinding>
  configure: (segment: CanvasSegment) => void
}
export const CanvasSurfaceContext = createContext<CanvasSurface | undefined>(undefined)
export function useCanvasSurface(): CanvasSurface | undefined {
  return useContext(CanvasSurfaceContext)
}
