/**
 * @file G6 节点弹性拖动
 * @description G6 负责输入和批量绘制。默认把指针位置传给实时力导向模型，持续漂浮模式沿用弹性联动。共用逐帧调度、暂停与清理。
 */
import { NodeEvent, type Graph, type IElementEvent } from '@antv/g6'
import type { Point } from './graph-layout'
import { createForces } from './graph-forces'
import type { SignalFrame } from './graph-signals'
import { createSpring, type GraphSpring } from './graph-spring'

interface DragOptions {
  current: () => SignalFrame | undefined
  pause: () => void
  resume: () => void
  fail: () => void
}
interface GraphDrag {
  active: () => boolean
  holding: () => boolean
  relax: () => void
  reset: () => void
  destroy: () => void
}

export function createGraphDrag(
  chart: Graph,
  container: HTMLElement,
  options: DragOptions,
): GraphDrag {
  let spring: GraphSpring | undefined
  let held: string | undefined
  let frame: number | undefined
  let last = 0
  let closed = false
  const view = container.ownerDocument?.defaultView

  function read(id: string): Point {
    const [x = 0, y = 0] = chart.getElementPosition(id)
    return { x, y }
  }
  function stop(): void {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
    spring = undefined
    held = undefined
  }
  function fail(): void {
    if (closed) return
    stop()
    options.fail()
  }
  function schedule(): void {
    if (frame === undefined && spring) frame = requestAnimationFrame(tick)
  }
  function move(): void {
    if (!held || frame !== undefined) return
    // 按住不动时会休眠，再次移动只计算新一帧的时间。
    last = performance.now()
    schedule()
  }
  function tick(now: number): void {
    frame = undefined
    if (!spring) return
    const { positions, settled } = spring.step((now - last) / 1000, held ? read(held) : undefined)
    last = now
    const done = settled && !held
    if (done) stop()
    // G6 在一次 translate 中同步提交节点和边，避免再叠一层补间动画。
    void chart.translateElementTo(positions, false).catch(fail)
    if (done) options.resume()
    else if (!settled) schedule()
  }
  function forces({ network, prefs }: SignalFrame): GraphSpring {
    return createForces(network, prefs, container.clientWidth, container.clientHeight, read)
  }
  function start(event: IElementEvent): void {
    const current = options.current()
    const id = event.target.id
    if (!current?.network.byId.has(id)) return
    options.pause()
    if (!spring && current.prefs.ambient) spring = createSpring(current.network, id, read)
    else {
      spring ??= forces(current)
      spring.grab(id)
    }
    held = id
    last = performance.now()
    schedule()
  }
  function release(): void {
    if (!spring || !held) return
    // 快速拖放可能在两帧之间完成，必须采样 G6 已写入的最后一个坐标。
    spring.step(0, read(held))
    held = undefined
    last = performance.now()
    schedule()
  }
  function reset(): void {
    if (!spring) return
    const positions = spring.restore()
    stop()
    void chart.translateElementTo(positions, false).catch(fail)
  }

  chart.on(NodeEvent.DRAG_START, start)
  chart.on(NodeEvent.DRAG, move)
  chart.on(NodeEvent.DRAG_END, release)
  container.addEventListener('contextmenu', release)
  container.addEventListener('pointercancel', release, true)
  view?.addEventListener('blur', release)
  view?.addEventListener('pointerup', release)
  return {
    active: () => !!spring,
    holding: () => !!held,
    relax() {
      const current = options.current()
      if (!current?.network.nodes.length || spring) return
      spring = forces(current)
      last = performance.now()
      schedule()
    },
    reset,
    destroy() {
      closed = true
      stop()
      chart.off(NodeEvent.DRAG_START, start)
      chart.off(NodeEvent.DRAG, move)
      chart.off(NodeEvent.DRAG_END, release)
      container.removeEventListener('contextmenu', release)
      container.removeEventListener('pointercancel', release, true)
      view?.removeEventListener('blur', release)
      view?.removeEventListener('pointerup', release)
    },
  }
}
