/**
 * @file 知识图谱局部弹簧模型
 * @description 用画布坐标模拟两层邻居的牵引。按住时主节点由 G6 控制，松手后所有位移衰减到拖动前的布局。
 */
import type { Point } from './graph-layout'
import type { Network } from './graph-model'

type Positions = Record<string, [number, number]>
interface Body extends Point {
  id: string
  home: Point
  vx: number
  vy: number
  parent?: Body
  ux: number
  uy: number
}
export interface GraphSpring {
  grab: (id: string) => void
  step: (seconds: number, held?: Point) => { positions: Positions; settled: boolean }
  restore: () => Positions
}

export function createSpring(
  network: Network,
  id: string,
  read: (id: string) => Point,
): GraphSpring {
  const bodies = new Map<string, Body>()
  function body(key: string): Body {
    const existing = bodies.get(key)
    if (existing) return existing
    const node = { id: key, home: read(key), x: 0, y: 0, vx: 0, vy: 0, ux: 0, uy: 0 }
    bodies.set(key, node)
    return node
  }

  let root: Body
  function grab(key: string): void {
    // 回弹途中可以抓住任意节点，沿用这一轮的静止坐标和当前速度。
    for (const node of bodies.values()) node.parent = undefined
    root = body(key)
    root.vx = root.vy = 0
    const direct = network.neighbors.get(key) ?? new Set<string>()
    function connect(node: Body, parent: Body): void {
      node.parent = parent
      const dx = node.home.x - parent.home.x
      const dy = node.home.y - parent.home.y
      const distance = Math.hypot(dx, dy) || 1
      node.ux = dx / distance
      node.uy = dy / distance
    }
    for (const neighbor of direct) {
      if (neighbor !== key) connect(body(neighbor), root)
    }
    for (const neighbor of direct) {
      for (const far of network.neighbors.get(neighbor) ?? []) {
        if (far === key || direct.has(far)) continue
        const node = body(far)
        if (!node.parent) connect(node, body(neighbor))
      }
    }
  }
  grab(id)

  function restore(): Positions {
    const positions: Positions = {}
    for (const node of bodies.values()) positions[node.id] = [node.home.x, node.home.y]
    return positions
  }

  function integrate(dt: number, held: boolean): boolean {
    let settled = true
    for (const node of bodies.values()) {
      if (held && node === root) continue
      const parent = node.parent
      let tx = 0,
        ty = 0
      if (parent) {
        // 沿连线的拉力稍强于横向牵引，二跳节点通过上一层延迟跟随。
        const pull = parent === root ? 0.39 : 0.32
        const axial = (parent.x * node.ux + parent.y * node.uy) * 0.15
        tx = parent.x * pull + axial * node.ux
        ty = parent.y * pull + axial * node.uy
      }
      const frequency = parent ? 23 : 14
      const damping = 2 * frequency * (parent ? 0.74 : 0.64)
      const dx = tx - node.x,
        dy = ty - node.y
      node.vx += (frequency * frequency * dx - damping * node.vx) * dt
      node.vy += (frequency * frequency * dy - damping * node.vy) * dt
      node.x += node.vx * dt
      node.y += node.vy * dt
      if (dx * dx + dy * dy > 0.0025 || node.vx * node.vx + node.vy * node.vy > 0.5) settled = false
    }
    return settled
  }

  return {
    grab,
    restore,
    step(seconds, held) {
      if (held) {
        const x = held.x - root.home.x
        const y = held.y - root.home.y
        if (seconds > 0) {
          // 保留短促甩动的惯性，限制高速指针产生的过冲。
          const scale = Math.min(1 / seconds, 1000 / (Math.hypot(x - root.x, y - root.y) || 1))
          root.vx = (x - root.x) * scale
          root.vy = (y - root.y) * scale
        }
        root.x = x
        root.y = y
      }
      // 分步积分使低帧率下的阻尼保持稳定，后台恢复时不追赶整段时间。
      const duration = Math.min(0.1, Math.max(0, seconds))
      const steps = Math.max(1, Math.ceil(duration * 180))
      let settled = false
      for (let i = 0; i < steps; i++) settled = integrate(duration / steps, !!held)
      if (settled && !held) return { positions: restore(), settled }
      if (settled) root.vx = root.vy = 0
      const positions: Positions = {}
      for (const node of bodies.values()) {
        if (held && node === root) continue
        positions[node.id] = [node.home.x + node.x, node.home.y + node.y]
      }
      return { positions, settled }
    },
  }
}
