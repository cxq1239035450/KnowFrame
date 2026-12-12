/**
 * @file 图谱布局与缩放计算
 * @description 按可用画布和用户设置预计算稳定的节点坐标与标签方位，缩放、平移和拖动交给 G6。
 */
import type { GraphNode, Network } from './graph-model'
import { DEFAULT_PREFS, type GraphPreferences } from './graph-preferences'

export interface Point {
  x: number
  y: number
}
export function nodeRadius(n: GraphNode, count: number, size = 100): number {
  return (
    (((n.group ? 9 : count > 100 ? 3.5 : 5.5) +
      Math.min(n.group ? 8 : 4, Math.sqrt(n.degree) * (n.group ? 1.35 : 0.65))) *
      size) /
    100
  )
}

export function positionNodes(
  network: Network,
  width: number,
  height: number,
  prefs: GraphPreferences = DEFAULT_PREFS,
): Map<string, Point> {
  const { nodes, edges } = network
  const count = nodes.length
  if (!count) return new Map()
  const step = Math.min(170, Math.max(28, Math.sqrt((width * height) / count) * 0.83))
  const positions = nodes.map((node, i) => {
    const radius = Math.sqrt(i + 1) * step * 0.54
    return {
      id: node.id,
      r: nodeRadius(node, count, prefs.nodeSize),
      x: Math.cos(i * 2.4) * radius,
      y: Math.sin(i * 2.4) * radius,
      dx: 0,
      dy: 0,
    }
  })
  const index = new Map(positions.map(p => [p.id, p]))
  const pairs = edges.map(edge => [index.get(edge.source)!, index.get(edge.target)!] as const)
  for (let round = 0; round < 115; round++) {
    const temp = 1 - round / 120
    for (const [a, b] of pairs) {
      const x = a.x - b.x,
        y = a.y - b.y
      const dist = Math.hypot(x, y) || 1
      const pull =
        ((dist - (step * prefs.distance) / 100) * 0.057 * prefs.linkStrength) / (dist * 100)
      a.dx -= x * pull
      a.dy -= y * pull
      b.dx += x * pull
      b.dy += y * pull
    }
    for (let i = 0; i < count; i++) {
      const a = positions[i]!
      for (let j = 0; j < i; j++) {
        const b = positions[j]!
        const x = a.x - b.x,
          y = a.y - b.y
        const square = x * x + y * y + 0.01
        const dist = Math.sqrt(square)
        const separation = Math.max(0, a.r + b.r + step * 0.32 - dist)
        const push =
          (step * step * 0.047 * prefs.repulsion) / 100 / square + (separation * 0.32) / dist
        a.dx += x * push
        a.dy += y * push
        b.dx -= x * push
        b.dy -= y * push
      }
    }
    for (const p of positions) {
      p.dx -= (p.x * 0.017 * prefs.gravity) / 100
      p.dy -= ((p.y * prefs.gravity) / 100) * 0.017 * Math.min(2, Math.max(0.55, width / height))
      const velocity = Math.max(1, Math.hypot(p.dx, p.dy) / (step * 0.42))
      p.x += (temp * p.dx) / velocity
      p.y += (temp * p.dy) / velocity
      p.dx *= 0.42
      p.dy *= 0.42
    }
  }
  const xs = positions.map(p => p.x),
    ys = positions.map(p => p.y)
  const left = Math.min(...xs),
    right = Math.max(...xs),
    top = Math.min(...ys),
    bottom = Math.max(...ys)
  const spacing = (span: number, distance: number): number =>
    Math.min(1.35, Math.max(1, span) / Math.max(1, distance))
  const padX = width > 510 ? 90 : 64
  const padY = height > 440 ? 85 : 58
  const sx = spacing(width - 2 * padX, right - left)
  const sy = spacing(height - 2 * padY, bottom - top)
  for (const p of positions) {
    p.x = (p.x - (left + right) / 2) * sx
    p.y = (p.y - (top + bottom) / 2) * sy
  }
  // 缩放坐标后圆点仍以屏幕像素绘制，需在最终尺寸下为节点和选中光圈留出空间。
  const gap = Math.min(18, Math.sqrt((width * height) / count) * 0.16)
  const maxX = Math.max(0, width / 2 - padX)
  const maxY = Math.max(0, height / 2 - padY)
  for (let pass = 0; pass < 12; pass++) {
    let changed = false
    for (let i = 0; i < count; i++) {
      const a = positions[i]!
      for (let j = 0; j < i; j++) {
        const b = positions[j]!
        const dx = a.x - b.x
        const dy = a.y - b.y
        const min = a.r + b.r + gap
        const squared = dx * dx + dy * dy
        if (squared >= (min - 0.1) ** 2) continue
        const distance = Math.sqrt(squared)
        const push = (min - distance) / 2
        const x = distance ? (push * dx) / distance : push
        const y = distance ? (push * dy) / distance : 0
        a.x += x
        a.y += y
        b.x -= x
        b.y -= y
        changed = true
      }
    }
    if (!changed) break
    for (const p of positions) {
      p.x = Math.max(-maxX, Math.min(maxX, p.x))
      p.y = Math.max(-maxY, Math.min(maxY, p.y))
    }
  }
  return new Map(positions.map(({ id, x, y }) => [id, { x, y }]))
}

export interface PositionedNode extends GraphNode, Point {
  radius: number
}
export interface GraphLabel {
  title: string
  offset: number
}
interface Rect {
  left: number
  right: number
  top: number
  bottom: number
}
function hits(a: Rect, b: Rect): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}
/** 标题只在画布上缩写。按显示宽度截断，并保留采集主题及日期以区分同平台的不同记录。 */
export function nodeTitle(node: GraphNode, width: number, count: number): string {
  let text =
    node.label
      .replace(/^视频分析[：:]\s*/, '')
      .replace(/\s+#shorts$/i, '')
      .trim() || node.label
  const parts = text.split(/\s+·\s+/)
  if (parts.length >= 3 && (node.entry?.kind === 'trend' || node.entry?.kind === 'persona')) {
    const topic = parts
      .at(-1)!
      .replace(/^[a-z]+\s+(?=[\u4e00-\u9fff])/i, '')
      .replace(/（[^）]*）/g, '')
      .replace(/\s*\d{4}-(\d{2}-\d{2})$/, ' $1')
    text = parts[0] + ' · ' + topic
  }
  const max = width < 460 || count > 50 ? 15 : count > 24 ? 18 : 22
  if (node.group === 'owner' && text.length > max) text = text.split(/\s*[(（]/)[0]?.trim() || text
  let used = 0
  let result = ''
  for (const ch of text) {
    used += ch.charCodeAt(0) < 128 ? 1 : 2
    if (used > max) return result.trimEnd() + '…'
    result += ch
  }
  return text
}

/** 分组和当前节点优先，拥挤时保留圆点，让用户放大或悬停查看标题。 */
export function arrangeLabels(
  nodes: PositionedNode[],
  width: number,
  height: number,
  active?: string,
): Map<string, GraphLabel> {
  const labels = new Map<string, GraphLabel>()
  const used: Rect[] = nodes.map(n => ({
    left: n.x - n.radius - 3,
    right: n.x + n.radius + 3,
    top: n.y - n.radius - 2,
    bottom: n.y + n.radius + 2,
  }))
  const weight = (n: GraphNode): number => (n.id === active ? 1e4 : (n.group ? 1000 : 0) + n.degree)
  for (const n of [...nodes].sort((a, b) => weight(b) - weight(a))) {
    if (Math.abs(n.x) > width / 2 || Math.abs(n.y) > height / 2) continue
    const title = nodeTitle(n, width, nodes.length)
    const half = Array.from(title).reduce(
      (size, ch) => size + (ch.charCodeAt(0) < 128 ? 4.1 : 7),
      10,
    )
    for (const direction of [1, -1]) {
      const offset = (n.radius + 14) * direction
      const rect = {
        left: n.x - half,
        right: n.x + half,
        top: n.y + offset - 10,
        bottom: n.y + offset + 10,
      }
      if (
        n.id !== active &&
        (rect.left < -width / 2 ||
          rect.right > width / 2 ||
          rect.top < -height / 2 ||
          rect.bottom > height / 2 ||
          used.some(box => hits(rect, box)))
      )
        continue
      used.push(rect)
      labels.set(n.id, { title, offset })
      break
    }
  }
  return labels
}
