/**
 * @file 知识图谱动效规划
 * @description 预设入场起点、位移时长和流光路径。引用始终从引用方流向被引方，分组连线沿当前探索方向展示。
 */
import type { GraphData } from '@antv/g6'
import type { Point } from './graph-layout'
import type { Network } from './graph-model'

export const INTRO_DURATION = 500
export const MOVE_DURATION = 260
export const LINK_DURATION = 160
export const CAMERA_DURATION = 180

/** 保留相对方位，分组先展开，等节点就位后再绘制连线。 */
export function introData(data: GraphData, { x: cx, y: cy }: Point): GraphData {
  return {
    nodes: data.nodes?.map(node => {
      const { x = cx, y = cy } = node.style ?? {}
      const ratio = node.style?.icon ? 0.55 : 0.24
      return {
        ...node,
        style: {
          ...node.style,
          x: cx + (Number(x) - cx) * ratio,
          y: cy + (Number(y) - cy) * ratio,
          opacity: 0,
        },
      }
    }),
  }
}
export interface Signal {
  from: string
  to: string
  colorId: string
}
export function signalPaths(graph: Network, active?: string): Signal[] {
  const max = active ? 10 : 3
  const edges = active
    ? graph.edges.filter(e => e.source === active || e.target === active)
    : graph.edges
  const count = Math.min(max, edges.length)
  const result: Signal[] = []
  for (let i = 0; i < count; i++) {
    const edge = edges[Math.floor((i * edges.length) / count)]!
    const reverse = edge.relation !== 'citation' && (!active || active === edge.target)
    result.push({
      from: reverse ? edge.target : edge.source,
      to: reverse ? edge.source : edge.target,
      colorId: edge.source,
    })
  }
  return result
}
