/**
 * @file 知识图谱关系模型
 * @description 用分组节点表达共同属性，保留显式引用方向。局部图按条目关联层数展开，可隐藏孤立节点。
 */
import type { KnowledgeEntryKind, KnowledgeGraphEntry } from '@knowframe/shared'
import { entryCategoryLabel, KIND_META } from '../knowledge-entry'

export const KIND_COLOR: Record<KnowledgeEntryKind, string> = {
  source: '#3478e9',
  analysis: '#8760d4',
  persona: '#00988f',
  trend: '#da527d',
  enterprise: '#4861ad',
  work: '#cf8118',
  'review-lesson': '#d4582a',
}
export const RELATIONS = {
  kind: '类型与分类',
  owner: '归属企业',
  site: '同源网站',
  citation: '条目引用',
} as const
export type Relation = keyof typeof RELATIONS
export const RELATION_KEYS = Object.keys(RELATIONS) as Relation[]

export interface GraphNode {
  id: string
  label: string
  color: string
  group?: Exclude<Relation, 'citation'>
  entry?: KnowledgeGraphEntry
  degree: number
}

export interface GraphEdge {
  source: string
  target: string
  relation: Relation
}

export interface Network {
  nodes: GraphNode[]
  edges: GraphEdge[]
  byId: Map<string, GraphNode>
  neighbors: Map<string, Set<string>>
}

export function siteOf(sourceUrl: string | null): string | undefined {
  if (!sourceUrl) return undefined
  try {
    const parsed = new URL(sourceUrl)
    return ['https:', 'http:'].includes(parsed.protocol)
      ? parsed.hostname.replace(/^www\./, '')
      : undefined
  } catch {
    return undefined
  }
}

function indexNetwork(nodes: GraphNode[], edges: GraphEdge[]): Network {
  const neighbors = new Map(nodes.map(n => [n.id, new Set<string>()]))
  const byId = new Map(nodes.map(n => [n.id, n]))
  for (const edge of edges) {
    neighbors.get(edge.source)?.add(edge.target)
    neighbors.get(edge.target)?.add(edge.source)
  }
  for (const node of nodes) node.degree = neighbors.get(node.id)?.size ?? 0
  return { nodes, edges, byId, neighbors }
}

export function buildNetwork(
  entries: KnowledgeGraphEntry[],
  names: ReadonlyMap<string, string>,
  relations: Relation[],
): Network {
  const nodes: GraphNode[] = entries.map(entry => ({
    id: entry.id,
    label: entry.title,
    color: KIND_COLOR[entry.kind],
    entry,
    degree: 0,
  }))
  const ids = new Set(entries.map(entry => entry.id))
  const edges: GraphEdge[] = []
  const groups = new Map<string, { node: GraphNode; members: string[] }>()
  function addGroup(
    entry: KnowledgeGraphEntry,
    group: Exclude<Relation, 'citation'>,
    key: string,
    label: string,
    color: string,
  ): void {
    if (!relations.includes(group)) return
    const id = group + ':' + key
    const record = groups.get(id) ?? { node: { id, label, color, group, degree: 0 }, members: [] }
    record.members.push(entry.id)
    groups.set(id, record)
  }
  for (const entry of entries) {
    addGroup(entry, 'kind', entry.kind, KIND_META[entry.kind].label, KIND_COLOR[entry.kind])
    const category = entryCategoryLabel(entry)
    if (category) addGroup(entry, 'kind', 'category:' + category, category, '#586d91')
    if (entry.profileId)
      addGroup(
        entry,
        'owner',
        entry.profileId,
        names.get(entry.profileId) ?? '企业 ' + entry.profileId.slice(0, 6),
        '#244172',
      )
    const site = siteOf(entry.sourceUrl)
    if (site) addGroup(entry, 'site', site, site, '#168884')
    if (relations.includes('citation')) {
      for (const target of new Set(entry.relatedIds)) {
        if (target !== entry.id && ids.has(target))
          edges.push({ source: entry.id, target, relation: 'citation' })
      }
    }
  }
  for (const { node, members } of groups.values()) {
    if (node.group === 'site' && members.length < 2) continue
    if (node.id.startsWith('kind:category:') && members.length < 2) continue
    nodes.push(node)
    for (const source of members)
      edges.push({ source, target: node.id, relation: node.group ?? 'kind' })
  }
  return indexNetwork(nodes, edges)
}

/** 一跳引用与共享分组并列展示，点击关联条目时可继续探索。 */
export function connections(network: Network, id: string): Map<string, string[]> {
  const related = new Map<string, string[]>()
  const record = (key: string, why: string): void => {
    if (key === id) return
    const list = related.get(key) ?? []
    if (!list.includes(why)) list.push(why)
    related.set(key, list)
  }
  for (const edge of network.edges) {
    if (edge.relation !== 'citation') continue
    if (edge.source === id) record(edge.target, '引用')
    if (edge.target === id) record(edge.source, '被引用')
  }
  const current = network.byId.get(id)
  for (const neighbor of network.neighbors.get(id) ?? []) {
    const node = network.byId.get(neighbor)
    if (node?.group) {
      for (const other of network.neighbors.get(neighbor) ?? []) record(other, node.label)
    } else if (current?.group) record(neighbor, current.label)
  }
  return related
}

/** 保留范围内的全部关系，重建邻接表和度数时不修改原图。 */
export function subgraph(network: Network, keep: Set<string>): Network {
  const nodes = network.nodes.filter(n => keep.has(n.id)).map(n => ({ ...n }))
  return indexNetwork(
    nodes,
    network.edges.filter(e => keep.has(e.source) && keep.has(e.target)),
  )
}

export function withoutOrphans(network: Network): Network {
  return subgraph(network, new Set(network.nodes.filter(n => n.degree > 0).map(n => n.id)))
}

/** 同组条目和双向引用各算一层。每个分组只遍历一次，避免反复扫描同一批成员。 */
export function localNetwork(network: Network, id: string, depth = 1): Network {
  if (!network.byId.has(id)) return indexNetwork([], [])
  const levels = Math.min(3, Math.max(1, Math.trunc(depth) || 1))
  const keep = new Set([id])
  let frontier = [id]
  for (let level = 0; level < levels && frontier.length; level++) {
    const next: string[] = []
    const addEntry = (target: string): void => {
      if (keep.has(target)) return
      keep.add(target)
      next.push(target)
    }
    for (const current of frontier) {
      for (const neighbor of network.neighbors.get(current) ?? []) {
        if (keep.has(neighbor)) continue
        if (network.byId.get(neighbor)?.group) {
          keep.add(neighbor)
          for (const member of network.neighbors.get(neighbor) ?? []) addEntry(member)
        } else addEntry(neighbor)
      }
    }
    frontier = next
  }
  return subgraph(network, keep)
}
