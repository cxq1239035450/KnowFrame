/**
 * @file G6 图谱动效控制
 * @description 协调力导向模拟、回放、聚焦与可选的持续漂浮效果。页面隐藏和切换布局时停止上一轮绘制。
 */
import { GraphEvent, type Graph, type GraphData, type IAnimateEvent } from '@antv/g6'
import { createGraphDrag } from './g6-drag'
import { createGraphFloat } from './g6-float'
import { introData, INTRO_DURATION, LINK_DURATION, MOVE_DURATION } from './graph-motion'
import { drawSignals, type SignalFrame } from './graph-signals'

interface GraphMotion {
  render: (
    data: GraphData,
    frame: SignalFrame,
    intro: boolean,
    moved: boolean,
    ready: () => void,
  ) => Promise<void>
  highlight: (id?: string) => void
  dragging: () => boolean
  moving: () => boolean
  interrupt: () => void
  destroy: () => void
}
export function createGraphMotion(
  chart: Graph,
  container: HTMLElement,
  layer: HTMLDivElement,
  fail: () => void,
): GraphMotion {
  let animation: IAnimateEvent['animation'] = null
  let current: SignalFrame | undefined
  let active: string | undefined
  let timer: number | undefined
  let closed = false
  let interrupted = false
  let pendingLayout = false
  let skipTransition = false
  let syncSignals: (() => void) | undefined
  let paused = true
  const floating = createGraphFloat(chart, {
    focus: () => active,
    sync: () => syncSignals?.(),
    fail,
  })
  function pause(): void {
    paused = true
    floating.pause()
    window.clearTimeout(timer)
    syncSignals = undefined
    layer.replaceChildren()
  }
  function display(): void {
    if (
      closed ||
      paused ||
      drag.active() ||
      !current?.motion ||
      !current.prefs.ambient ||
      document.hidden
    )
      return
    syncSignals = drawSignals(layer, chart, current, active)
    floating.resume(current.network)
  }
  function resume(): void {
    paused = false
    display()
  }
  function settle(): void {
    pause()
    if (!closed && current?.motion) timer = window.setTimeout(resume, 100)
  }
  function finish(): void {
    skipTransition = true
    const running = animation
    animation = null
    // G6 等待整批动画的 finished，取消会使该 Promise 被拒绝。
    running?.finish()
  }
  function interrupt(): void {
    interrupted = true
    pendingLayout = false
    drag.reset()
    floating.reset()
    current = undefined
    pause()
    finish()
  }
  function visibility(): void {
    if (document.hidden) {
      if (drag.active() && !current?.prefs.ambient) pendingLayout = true
      drag.reset()
      pause()
      finish()
    } else {
      if (pendingLayout) drag.relax()
      pendingLayout = false
      resume()
    }
  }
  chart.on(GraphEvent.BEFORE_ANIMATE, (event: IAnimateEvent) => {
    if (!event.animation) return
    animation = event.animation
    if (closed || (skipTransition && !current) || document.hidden) finish()
  })
  chart.on(GraphEvent.AFTER_ANIMATE, (event: IAnimateEvent) => {
    if (animation === event.animation) animation = null
  })
  chart.on(GraphEvent.BEFORE_TRANSFORM, pause)
  chart.on(GraphEvent.AFTER_TRANSFORM, settle)
  const drag = createGraphDrag(chart, container, {
    current: () => (current?.motion && !document.hidden ? current : undefined),
    pause,
    resume: settle,
    fail,
  })
  container.addEventListener('pointerdown', finish, true)
  container.addEventListener('wheel', finish, { capture: true, passive: true })
  document.addEventListener('visibilitychange', visibility)
  return {
    async render(data, frame, intro, moved, ready) {
      interrupted = false
      skipTransition = false
      current = undefined
      pause()
      const play = frame.motion && !document.hidden
      const live = play && !frame.prefs.ambient
      const entering = play && !live && intro
      if (entering) {
        const cx = container.clientWidth / 2
        const cy = container.clientHeight / 2
        // 重播时视口可能已经平移缩放，入场原点需换算回画布坐标。
        const [x = cx, y = cy] = chart.rendered ? chart.getCanvasByViewport([cx, cy]) : [cx, cy]
        chart.setOptions({ animation: false })
        chart.setData(introData(data, { x, y }))
        await chart.render()
        if (closed) return
        ready()
      }
      const transition = play && !live && !skipTransition && (entering || moved)
      chart.setOptions({
        animation: transition
          ? {
              duration: entering ? INTRO_DURATION : MOVE_DURATION,
              easing: 'cubic-bezier(0.22, 0.8, 0.32, 1)',
            }
          : false,
      })
      // 低帧率下 G6 的边可能比节点晚一帧，分两步绘制可避免线段悬空。
      const links = transition ? data.edges : undefined
      chart.setData(links?.length ? { nodes: data.nodes } : data)
      await chart.render()
      if (closed) return
      if (links?.length) {
        chart.setOptions({
          animation:
            skipTransition || document.hidden
              ? false
              : { duration: LINK_DURATION, easing: 'ease-out' },
        })
        chart.addEdgeData(links)
        await chart.draw()
      }
      if (closed || interrupted) return
      // 仅调整颜色等外观时跳过布局动画，后续工具栏缩放仍需响应动效偏好。
      if (frame.motion && (!transition || skipTransition)) chart.setOptions({ animation: true })
      current = frame
      if (!entering) ready()
      if (frame.motion && !frame.prefs.ambient && (intro || moved)) {
        pendingLayout = document.hidden
        if (!pendingLayout) drag.relax()
      }
      resume()
    },
    highlight(id) {
      if (active === id) return
      active = id
      display()
    },
    dragging: drag.holding,
    moving: drag.active,
    interrupt,
    destroy() {
      closed = true
      drag.destroy()
      floating.destroy()
      interrupt()
      document.removeEventListener('visibilitychange', visibility)
      container.removeEventListener('pointerdown', finish, true)
      container.removeEventListener('wheel', finish, true)
    },
  }
}
