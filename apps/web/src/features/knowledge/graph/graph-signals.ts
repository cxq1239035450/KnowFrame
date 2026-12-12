/**
 * @file 知识图谱关系动效层
 * @description 用 G6 的视口坐标定位光环和关系光点。节点漂浮时只更新锚点和路径，保留浏览器当前的动画进度。
 */
import type { Graph } from '@antv/g6'
import type { Network } from './graph-model'
import { nodeRadius, type Point } from './graph-layout'
import { signalPaths } from './graph-motion'
import { nodeColor, type GraphPreferences } from './graph-preferences'

export interface SignalFrame {
  network: Network
  prefs: GraphPreferences
  motion: boolean
}

interface Anchor extends Point {
  radius: number
}

export function drawSignals(
  layer: HTMLDivElement,
  chart: Graph,
  frame: SignalFrame,
  active?: string,
): () => void {
  const { network, prefs, motion } = frame
  layer.replaceChildren()
  if (!motion || document.hidden) return () => undefined

  // 多条光路可能共享同一个端点，每次重定位只投影一次。
  const anchors = new Map<string, Anchor>()
  function anchor(id: string): Anchor {
    const previous = anchors.get(id)
    if (previous) return previous
    const radius = nodeRadius(network.byId.get(id)!, network.nodes.length, prefs.nodeSize)
    const point = { x: 0, y: 0, radius }
    anchors.set(id, point)
    return point
  }
  function effect(type: string, color: string): HTMLSpanElement {
    const el = document.createElement('span')
    el.className = type
    el.style.color = color
    el.style.left = el.style.top = '0'
    layer.append(el)
    return el
  }
  const selected = active ? network.byId.get(active) : undefined
  const centers = selected
    ? [selected]
    : network.nodes
        .filter(node => node.group)
        .sort((a, b) => b.degree - a.degree)
        .slice(0, 3)
  if (!centers.length && network.nodes[0]) centers.push(network.nodes[0])
  const rings = centers.map((node, i) => {
    const ring = effect('kg-ring', nodeColor(node, prefs))
    ring.style.animationDelay = selected ? '0s' : -1.3 * i + 's'
    return { ring, center: anchor(node.id) }
  })
  layer.classList.toggle('kg-tracing', !!selected)
  const dots = signalPaths(network, selected?.id).map(({ from, to, colorId }, i) => {
    const color = selected
      ? prefs.dark
        ? '#c6acff'
        : '#855ad5'
      : nodeColor(network.byId.get(colorId)!, prefs)
    const dot = effect('kg-signal', color)
    dot.style.animationDelay = selected ? (i % 5) * 85 + 'ms' : -i * 1.13 + 's'
    return { dot, start: anchor(from), end: anchor(to) }
  })

  function reposition(): void {
    if (document.hidden || !anchors.size) return
    const zoom = chart.getZoom()
    for (const [id, point] of anchors) {
      const [x = NaN, y = NaN] = chart.getViewportByCanvas(chart.getElementPosition(id))
      point.x = x
      point.y = y
    }
    for (const { ring, center } of rings) {
      const visible = Number.isFinite(center.x) && Number.isFinite(center.y)
      ring.style.visibility = visible ? '' : 'hidden'
      if (!visible) continue
      // 独立的 translate 不会覆盖 CSS 关键帧的缩放或旋转。
      ring.style.translate = center.x + 'px ' + center.y + 'px'
      ring.style.setProperty('--kg-radius', center.radius * zoom + 5 + 'px')
    }
    for (const { dot, start, end } of dots) {
      const dx = end.x - start.x,
        dy = end.y - start.y
      const length = Math.hypot(dx, dy)
      const inset = start.radius * zoom + 4
      const travel = length - inset - end.radius * zoom - 4
      const visible = Number.isFinite(travel) && travel >= 12
      dot.style.visibility = visible ? '' : 'hidden'
      if (!visible) continue
      const x = start.x + (dx * inset) / length,
        y = start.y + (dy * inset) / length
      dot.style.translate = x + 'px ' + y + 'px'
      dot.style.setProperty('--kg-travel', travel + 'px')
      dot.style.setProperty('--kg-angle', Math.atan2(dy, dx) + 'rad')
    }
  }
  reposition()
  return reposition
}
