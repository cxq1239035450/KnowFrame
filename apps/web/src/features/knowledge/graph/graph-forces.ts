/**
 * @file 知识图谱实时力导向布局
 * @description 用同一组力驱动展开、筛选和拖放。固定指针下的节点，松手后在当前布局继续求解并降温，所有计时由画布统一管理。
 */
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationNodeDatum,
} from 'd3-force'
import { nodeRadius, type Point } from './graph-layout'
import type { Network } from './graph-model'
import type { GraphPreferences } from './graph-preferences'
import type { GraphSpring } from './graph-spring'

interface Body extends SimulationNodeDatum {
  id: string
  x: number
  y: number
  radius: number
}

export function createForces(
  network: Network,
  prefs: GraphPreferences,
  width: number,
  height: number,
  read: (id: string) => Point,
): GraphSpring {
  const count = network.nodes.length
  const nodes: Body[] = network.nodes.map(node => ({
    id: node.id,
    ...read(node.id),
    radius: nodeRadius(node, count, prefs.nodeSize),
  }))
  const index = new Map(nodes.map(node => [node.id, node]))
  const spacing = Math.min(
    172,
    Math.max(22, Math.sqrt((width * height) / Math.max(1, count)) * 0.77),
  )
  const marginX = Math.min(80, width * 0.16)
  const marginY = Math.min(96, height * 0.18)
  const gravity = (0.055 * prefs.gravity) / 100
  // forceLink 会就地替换端点，不能把知识库的引用关系直接交给它。
  const links = network.edges.map(({ source, target }) => {
    const degree = Math.min(network.byId.get(source)!.degree, network.byId.get(target)!.degree)
    return {
      source,
      target,
      strength: Math.min(0.9, (0.38 * prefs.linkStrength) / 100 / Math.sqrt(Math.max(1, degree))),
    }
  })
  const simulation = forceSimulation(nodes)
    .stop()
    .alphaDecay(0.045)
    .velocityDecay(0.47)
    .force(
      'links',
      forceLink<Body, (typeof links)[number]>(links)
        .id(node => node.id)
        .distance((spacing * 0.78 * prefs.distance) / 100)
        .strength(link => link.strength),
    )
    .force(
      'repulsion',
      forceManyBody<Body>()
        .distanceMin(spacing * 0.34)
        .strength((-spacing * spacing * 0.035 * prefs.repulsion) / 100),
    )
    .force('x', forceX<Body>(width / 2).strength(gravity))
    .force(
      'y',
      forceY<Body>(height / 2).strength(gravity * Math.min(1.9, Math.max(0.6, width / height))),
    )
    .force(
      'collision',
      forceCollide<Body>().radius(node => node.radius + Math.min(13, spacing * 0.1)),
    )
  // 靠近边缘时逐渐增加向内的力，避免多个节点齐刷刷地停在同一条边界上。
  simulation.force('bounds', alpha => {
    const inset = Math.min(42, spacing * 0.28)
    const x = Math.max(0, width / 2 - marginX - inset)
    const y = Math.max(0, height / 2 - marginY - inset)
    for (const node of nodes) {
      const dx = node.x - width / 2
      const dy = node.y - height / 2
      node.vx = (node.vx ?? 0) - Math.sign(dx) * Math.max(0, Math.abs(dx) - x) * alpha * 0.38
      node.vy = (node.vy ?? 0) - Math.sign(dy) * Math.max(0, Math.abs(dy) - y) * alpha * 0.38
    }
  })
  let grabbed: Body | undefined
  let remainder = 0
  let quiet = 0
  function free(): void {
    if (!grabbed) return
    grabbed.fx = grabbed.fy = null
    grabbed = undefined
    simulation.alpha(Math.max(0.48, simulation.alpha()))
    quiet = 0
  }
  function snapshot(omit?: Body): Record<string, [number, number]> {
    const positions: Record<string, [number, number]> = {}
    for (const node of nodes) {
      if (node !== omit) positions[node.id] = [node.x, node.y]
    }
    return positions
  }
  return {
    grab(id) {
      free()
      grabbed = index.get(id)
      quiet = 0
    },
    step(seconds, held) {
      if (grabbed && held) {
        if (held.x !== grabbed.fx || held.y !== grabbed.fy) {
          simulation.alpha(Math.max(0.45, simulation.alpha()))
          quiet = 0
        }
        grabbed.x = grabbed.fx = held.x
        grabbed.y = grabbed.fy = held.y
      } else if (!held) free()
      // 固定物理步长，把各刷新率的输入换算到同一衰减曲线。
      remainder += Math.max(0, Math.min(0.1, seconds)) * 72
      while (remainder >= 1 && quiet < 6) {
        simulation.tick()
        remainder--
        let fastest = 0
        for (const node of nodes) {
          if (node === grabbed) continue
          node.x = Math.max(marginX, Math.min(width - marginX, node.x))
          node.y = Math.max(marginY, Math.min(height - marginY, node.y))
          fastest = Math.max(fastest, Math.abs(node.vx ?? 0), Math.abs(node.vy ?? 0))
        }
        quiet = fastest < 0.035 || simulation.alpha() < 0.003 ? quiet + 1 : 0
      }
      return { positions: snapshot(grabbed), settled: quiet >= 6 }
    },
    restore: () => snapshot(),
  }
}
