/**
 * @file 图谱滚轮缩放
 * @description 鼠标位置是缩放中心，连续滚动更新同一目标倍率。拖动、切图或离开页面时取消余下的惯性。
 */
import type { Graph } from '@antv/g6'

interface GraphZoom {
  stop: () => void
  destroy: () => void
}

export function createGraphZoom(
  chart: Graph,
  container: HTMLElement,
  enabled: () => boolean,
  fail: () => void,
): GraphZoom {
  let frame: number | undefined
  let target = 1
  let origin: [number, number] = [0, 0]
  let last = 0
  let closed = false

  function stop(): void {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
  }
  function apply(zoom: number): void {
    void chart.zoomTo(zoom, false, origin).catch(() => {
      stop()
      if (!closed) fail()
    })
  }
  function tick(now: number): void {
    frame = undefined
    if (closed || document.hidden) return
    const ratio = Math.log(target / chart.getZoom())
    const dt = Math.max(1, now - last)
    last = now
    if (Math.abs(ratio) < 0.002) {
      apply(target)
      return
    }
    apply(target * Math.exp(-ratio * Math.exp(-dt / 53)))
    frame = requestAnimationFrame(tick)
  }
  function wheel(event: WheelEvent): void {
    if (!chart.rendered || !event.deltaY) return
    event.preventDefault()
    const rect = container.getBoundingClientRect()
    origin = [event.clientX - rect.left, event.clientY - rect.top]
    const multiplier = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1
    const delta = Math.max(-200, Math.min(200, event.deltaY * multiplier))
    const current = frame === undefined ? chart.getZoom() : target
    target = Math.max(
      0.3,
      Math.min(4, current * Math.exp(-delta * (event.ctrlKey ? 0.008 : 0.0022))),
    )
    if (!enabled()) {
      stop()
      apply(target)
    } else if (frame === undefined) {
      last = performance.now()
      frame = requestAnimationFrame(tick)
    }
  }
  container.addEventListener('wheel', wheel, { passive: false })
  container.addEventListener('pointerdown', stop)
  document.addEventListener('visibilitychange', stop)
  return {
    stop,
    destroy() {
      closed = true
      stop()
      container.removeEventListener('wheel', wheel)
      container.removeEventListener('pointerdown', stop)
      document.removeEventListener('visibilitychange', stop)
    },
  }
}
