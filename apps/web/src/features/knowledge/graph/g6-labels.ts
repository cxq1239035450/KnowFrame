/**
 * @file G6 图谱名称缩放淡出
 * @description 按焦点与关联数决定名称避让顺序，按缩放比例更新文字和背景，不改动节点坐标或触发布局。
 */
import { GraphEvent, Label, type Graph } from '@antv/g6'
import type { Network } from './graph-model'
import type { GraphPreferences } from './graph-preferences'

interface GraphLabels {
  update: (network: Network, prefs: GraphPreferences) => void
  highlight: (id?: string) => void
  destroy: () => void
}

export function compareLabels(
  network: Network | undefined,
  active: string | undefined,
  a: string,
  b: string,
): -1 | 0 | 1 {
  if (a === b) return 0
  if (a === active) return -1
  if (b === active) return 1
  const left = network?.byId.get(a)
  const right = network?.byId.get(b)
  if (!!left?.group !== !!right?.group) return left?.group ? -1 : 1
  const difference = (right?.degree ?? 0) - (left?.degree ?? 0)
  return difference === 0 ? 0 : difference > 0 ? 1 : -1
}

function fade(zoom: number, threshold: number): number {
  if (!threshold) return 1
  const t = Math.max(0, Math.min(1, ((zoom * 100) / threshold - 0.45) / 0.55))
  return t * t * (3 - 2 * t)
}

function paint(label: Label, alpha: number, focused: boolean): void {
  if (label.destroyed) return
  // G6 的复合标签分别绘制文字和底色。保留父标签的样式以便移开焦点时恢复自动避让。
  const apply = (part: 'text' | 'background', base: number): void => {
    const shape = label.getShape(part)
    if (!shape) return
    const opacity = base * (focused ? 1 : alpha)
    if (shape.style.opacity !== opacity) shape.style.opacity = opacity
    const hidden = !focused && (alpha === 0 || label.style.visibility === 'hidden')
    const visibility = hidden ? 'hidden' : 'visible'
    if (shape.style.visibility !== visibility) shape.style.visibility = visibility
  }
  apply('text', Number(label.style.opacity ?? 1))
  apply('background', Number(label.style.backgroundOpacity ?? 1))
}

export function createGraphLabels(chart: Graph, fail: () => void): GraphLabels {
  const labels = new Map<string, Label>()
  let threshold = 0
  let alpha = 1
  let active: string | undefined
  let closed = false
  let frame: number | undefined
  let timer: number | undefined

  function refresh(): void {
    if (closed || !labels.size) return
    const next = fade(chart.getZoom(), threshold)
    if (next === 1 && alpha === 1) {
      const focus = active && labels.get(active)
      if (focus) paint(focus, 1, true)
      return
    }
    alpha = next
    for (const [id, label] of labels) paint(label, alpha, id === active)
  }
  function schedule(): void {
    if (closed || frame !== undefined || !labels.size) return
    frame = requestAnimationFrame(() => {
      frame = undefined
      try {
        refresh()
      } catch {
        fail()
      }
    })
  }
  function transform(): void {
    if (!labels.size || (!threshold && !active)) return
    schedule()
    // G6 的自动避让在视口变化时节流 50ms，最后一次避让后确保焦点名称仍可见。
    if (active && !closed) {
      window.clearTimeout(timer)
      timer = window.setTimeout(schedule, 60)
    }
  }
  function reapply(): void {
    // G6 在状态动画首帧前重写标签样式，等到下一帧会短暂露出已淡出的名称。
    if (alpha === 1 && !active) return
    try {
      refresh()
    } catch {
      fail()
    }
  }
  function drawn(): void {
    reapply()
    if (active) schedule()
  }
  chart.on(GraphEvent.AFTER_TRANSFORM, transform)
  chart.on(GraphEvent.BEFORE_ANIMATE, reapply)
  chart.on(GraphEvent.AFTER_DRAW, drawn)

  return {
    update(network, prefs) {
      labels.clear()
      if (closed || !prefs.labels) return
      threshold = prefs.textFade
      const scene = chart.getCanvas().document
      for (const label of scene.getElementsByClassName('label')) {
        const id = label.parentElement?.id
        if (id && network.byId.has(id) && label instanceof Label) labels.set(id, label)
      }
      refresh()
    },
    highlight(id) {
      if (closed || active === id) return
      const previous = active && labels.get(active)
      if (previous) paint(previous, alpha, false)
      active = id
      const next = id && labels.get(id)
      if (next) paint(next, alpha, true)
    },
    destroy() {
      closed = true
      labels.clear()
      chart.off(GraphEvent.AFTER_TRANSFORM, transform)
      chart.off(GraphEvent.BEFORE_ANIMATE, reapply)
      chart.off(GraphEvent.AFTER_DRAW, drawn)
      if (frame !== undefined) cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    },
  }
}
