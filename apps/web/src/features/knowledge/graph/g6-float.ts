/**
 * @file 知识图谱空闲漂浮
 * @description 从稳定布局计算小幅绝对位移，按节点错开节奏。拖动和视口操作期间保留相位，变更布局前恢复基准坐标。
 */
import type { Graph } from '@antv/g6'
import type { Network } from './graph-model'

type Positions = Record<string, [number, number]>
interface FloatOptions {
  focus: () => string | undefined
  sync: () => void
  fail: () => void
}
interface GraphFloat {
  resume: (network: Network) => void
  pause: () => void
  reset: () => void
  destroy: () => void
}

function prepare(chart: Graph, network: Network) {
  const origins: Positions = {}
  const positions: Positions = {}
  const density = Math.min(1, Math.sqrt(36 / network.nodes.length))
  const nodes = network.nodes.map(({ id, group }) => {
    const [x = 0, y = 0] = chart.getElementPosition(id)
    origins[id] = [x, y]
    const point: [number, number] = [x, y]
    positions[id] = point
    // 同一节点每次进入图谱都沿相同轨迹运动，连续编号也应有不同的相位。
    let hash = 0
    for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 0x9e3779b1)
    return {
      id,
      point,
      x,
      y,
      phase: ((hash >>> 0) / 0x100000000) * Math.PI * 2,
      rate: (group ? 0.51 : 0.66) + (hash & 255) / 900,
      radius: (group ? 2.7 : 4.4) * density,
      time: 0,
      amplitude: 0,
    }
  })
  return { nodes, origins, positions }
}

export function createGraphFloat(chart: Graph, options: FloatOptions): GraphFloat {
  let layout: ReturnType<typeof prepare> | undefined
  let frame: number | undefined
  let last = 0
  let interval = 0
  let changed = false
  let closed = false

  function pause(): void {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
  }
  function fail(): void {
    if (closed) return
    pause()
    options.fail()
  }
  function tick(now: number): void {
    frame = undefined
    if (!layout || closed || document.hidden) return
    frame = requestAnimationFrame(tick)
    if (now - last < interval) return
    const dt = Math.min((now - last) / 1000, 0.12)
    last = now
    const start = performance.now()
    const focus = options.focus()
    const scale = 1 / Math.max(1, chart.getZoom())
    const ease = 1 - Math.exp(-2.2 * dt)
    for (const node of layout.nodes) {
      if (node.id === focus) continue
      node.time += dt * node.rate
      node.amplitude += (node.radius * scale - node.amplitude) * ease
      node.point[0] = node.x + 0.74 * node.amplitude * Math.sin(node.phase + node.time * 0.81)
      node.point[1] = node.y + node.amplitude * Math.cos(node.phase * 2 + node.time)
    }
    changed = true
    // G6 在返回 Promise 前已同步更新模型和连线，光点可在这一帧直接跟随。
    void chart.translateElementTo(layout.positions, false).catch(fail)
    options.sync()
    // 位移很小，限制刷新频率，复杂图绘制耗时上升时给交互留出时间。
    interval = Math.max(
      layout.nodes.length > 80 ? 75 : 40,
      Math.min(160, (performance.now() - start) * 4),
    )
  }
  return {
    resume(network) {
      if (closed || frame !== undefined || !network.nodes.length || document.hidden) return
      layout ??= prepare(chart, network)
      last = performance.now()
      frame = requestAnimationFrame(tick)
    },
    pause,
    reset() {
      pause()
      if (layout && changed && !closed)
        void chart.translateElementTo(layout.origins, false).catch(fail)
      layout = undefined
      changed = false
    },
    destroy() {
      closed = true
      pause()
      layout = undefined
    },
  }
}
