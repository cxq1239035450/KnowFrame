/**
 * @file 知识图谱时间序列
 * @description 在当前可见范围内按条目创建时间逐步揭示分组和关系。每帧重建邻接与计数，最后一帧复用完整图谱。
 */
import { subgraph, type Network } from './graph-model'

const MAX_TIMELINE_STEPS = 30

export function timelineSteps(network: Network): Network[] {
  const entries = network.nodes
    .flatMap(node => (node.entry ? [node.entry] : []))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
  if (!entries.length) return []

  const count = Math.min(entries.length, MAX_TIMELINE_STEPS)
  const frames: Network[] = []
  const visible = new Set<string>()
  let next = 0
  for (let step = 1; step < count; step++) {
    // 各批次大小最多相差一条，避免大图播放过久或末帧集中出现大量节点。
    const end = Math.ceil((step * entries.length) / count)
    while (next < end) {
      const { id } = entries[next++]!
      visible.add(id)
      for (const neighbor of network.neighbors.get(id) ?? []) {
        if (network.byId.get(neighbor)?.group) visible.add(neighbor)
      }
    }
    frames.push(subgraph(network, visible))
  }
  frames.push(network)
  return frames
}
