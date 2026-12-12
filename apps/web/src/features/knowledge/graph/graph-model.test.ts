/**
 * @file 知识图谱模型测试
 * @description 校验分组和引用的边界、局部图解释、布局稳定性及标签避让。
 */
import type { KnowledgeGraphEntry } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import { EXAMPLE_ENTRIES, EXAMPLE_NAMES } from './graph-example'
import { arrangeLabels, nodeRadius, positionNodes } from './graph-layout'
import { buildNetwork, connections, localNetwork, RELATION_KEYS, siteOf } from './graph-model'

function entry(id: string, fields: Partial<KnowledgeGraphEntry> = {}): KnowledgeGraphEntry {
  return {
    id,
    title: id,
    kind: 'source',
    category: null,
    profileId: null,
    currentVersion: 1,
    updatedAt: '2026-01-01T00:00:00Z',
    createdAt: '2026-01-01T00:00:00Z',
    sourceUrl: null,
    relatedIds: [],
    ...fields,
  }
}
const names = new Map([['p', '品牌商']])
const entries = [
  entry('a', { sourceUrl: 'https://www.example.com/a', profileId: 'p', category: 'industry' }),
  entry('b', { sourceUrl: 'https://example.com/b', category: 'industry' }),
  entry('c', { profileId: 'p', kind: 'analysis', category: 'video-analysis' }),
  entry('d', { kind: 'work', relatedIds: ['a', 'a', 'd', 'other'] }),
  entry('e', { kind: 'trend' }),
]
describe('图谱关系', () => {
  it('同一来源按网站合并，通用条目不虚构企业，类型和分类不重复', () => {
    const graph = buildNetwork(entries, names, RELATION_KEYS)
    expect(graph.byId.get('site:example.com')?.degree).toBe(2)
    expect(graph.byId.get('owner:p')?.label).toBe('品牌商')
    expect(graph.byId.get('kind:category:行业资讯')?.degree).toBe(2)
    expect(graph.edges.filter(e => e.relation === 'owner')).toHaveLength(2)
    expect(graph.byId.has('kind:category:视频分析')).toBe(false)
    expect(siteOf('file:///a')).toBeUndefined()
    expect(siteOf('abc')).toBeUndefined()
  })
  it('只保留图内引用，引用与被引用方向可区分', () => {
    const graph = buildNetwork(entries, names, ['citation'])
    expect(graph.edges).toEqual([{ source: 'd', target: 'a', relation: 'citation' }])
    expect(connections(graph, 'd').get('a')).toEqual(['引用'])
    expect(connections(graph, 'a').get('d')).toEqual(['被引用'])
    expect(connections(graph, 'b').size).toBe(0)
  })
  it('单个条目聚焦只保留直接引用和共同属性，保留全部关联原因', () => {
    const graph = buildNetwork(entries, names, RELATION_KEYS)
    expect(connections(graph, 'a').get('b')).toEqual(['外部资料', '行业资讯', 'example.com'])
    expect(connections(graph, 'a').get('c')).toEqual(['品牌商'])
    const local = localNetwork(graph, 'a')
    expect(local.nodes.filter(n => n.entry).map(n => n.id)).toEqual(['a', 'b', 'c', 'd'])
    expect([...connections(graph, 'owner:p').keys()]).toEqual(['a', 'c'])
    expect(graph.byId.has('e')).toBe(true)
  })
})
describe('图谱视口', () => {
  it('空集与单点可布局，重绘保持稳定且所有坐标有限', () => {
    expect(positionNodes(buildNetwork([], names, []), 600, 380).size).toBe(0)
    expect(positionNodes(buildNetwork([entry('a')], names, []), 600, 380).get('a')).toEqual({
      x: 0,
      y: 0,
    })
    const full = buildNetwork(entries, names, RELATION_KEYS)
    const map = positionNodes(full, 680, 450)
    expect(positionNodes(full, 680, 450)).toEqual(map)
    for (const p of map.values()) {
      expect(Math.abs(p.x)).toBeLessThanOrEqual(277)
      expect(Math.abs(p.y)).toBeLessThanOrEqual(168)
    }
  })
  it('较矮画布中分组节点与周围条目保持间距', () => {
    const graph = buildNetwork(EXAMPLE_ENTRIES, EXAMPLE_NAMES, RELATION_KEYS)
    const positions = positionNodes(graph, 690, 350)
    for (const hub of graph.nodes.filter(node => node.group)) {
      const a = positions.get(hub.id)!
      for (const other of graph.nodes) {
        if (other === hub) continue
        const b = positions.get(other.id)!
        const radii = nodeRadius(hub, graph.nodes.length) + nodeRadius(other, graph.nodes.length)
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(radii + 8)
      }
    }
  })
  it('重叠标签保留可读的优先标题', () => {
    const nodes = buildNetwork(entries, names, []).nodes.map(n => ({ ...n, x: 0, y: 0, radius: 7 }))
    const labels = arrangeLabels(nodes, 400, 400, 'd')
    expect(labels.size).toBe(2)
    expect(labels.has('d')).toBe(true)
  })
})
