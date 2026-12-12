/**
 * @file 知识图谱范围测试
 * @description 检验局部图按条目关系分层、保留引用方向与共享属性，并隔离筛选后的图索引。
 */
import type { KnowledgeGraphEntry } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildNetwork,
  connections,
  localNetwork,
  type Network,
  withoutOrphans,
} from './graph-model'

function entry(id: string, values: Partial<KnowledgeGraphEntry> = {}): KnowledgeGraphEntry {
  return {
    id,
    title: id,
    kind: 'source',
    profileId: null,
    category: null,
    sourceUrl: null,
    relatedIds: [],
    currentVersion: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...values,
  }
}

function entryIds(network: Network): string[] {
  return network.nodes.filter(node => node.entry).map(node => node.id)
}

const graph = buildNetwork(
  [
    entry('a', { relatedIds: ['b', 'outside'], profileId: 'p' }),
    entry('b', { relatedIds: ['a'], profileId: 'p', sourceUrl: 'https://sample.org/b' }),
    entry('c', { sourceUrl: 'https://sample.org/c' }),
    entry('d', { relatedIds: ['c', 'e'] }),
    entry('e'),
    entry('orphan', { relatedIds: ['outside'] }),
  ],
  new Map([['p', '品牌商']]),
  ['owner', 'site', 'citation'],
)

describe('局部知识图谱', () => {
  it('默认只展开一层，保留双向引用和所有直接共享分组', () => {
    const local = localNetwork(graph, 'a')
    expect([...local.byId.keys()]).toEqual(['a', 'b', 'owner:p'])
    expect(connections(local, 'a').get('b')).toEqual(['引用', '被引用', '品牌商'])
    expect(local.byId.get('b')?.degree).toBe(2)
    expect(graph.byId.get('b')?.degree).toBe(3)
    expect(localNetwork(graph, 'a', 1)).toEqual(local)
    expect(localNetwork(graph, 'a', 0)).toEqual(local)
  })

  it('共享分组只算一层，沿被引用方向继续展开，限制三层并排除图外目标', () => {
    const second = localNetwork(graph, 'a', 2)
    expect(entryIds(second)).toEqual(['a', 'b', 'c'])
    expect(connections(second, 'b').get('c')).toEqual(['sample.org'])
    const third = localNetwork(graph, 'a', 3)
    expect(entryIds(third)).toEqual(['a', 'b', 'c', 'd'])
    expect(connections(third, 'c').get('d')).toEqual(['被引用'])
    expect([...third.neighbors.get('d')!]).toEqual(['c'])
    expect(
      third.edges.every(edge => third.byId.has(edge.source) && third.byId.has(edge.target)),
    ).toBe(true)
    expect(localNetwork(graph, 'a', 4)).toEqual(third)
  })

  it('以分组为中心从成员开始扩展', () => {
    expect(entryIds(localNetwork(graph, 'site:sample.org'))).toEqual(['b', 'c'])
    expect(entryIds(localNetwork(graph, 'site:sample.org', 2))).toEqual(['a', 'b', 'c', 'd'])
  })

  it('无效中心与空集返回无残留索引的空图', () => {
    const empty = buildNetwork([], new Map(), [])
    expect(localNetwork(graph, 'outside', 3)).toEqual(empty)
    expect(localNetwork(empty, 'a')).toEqual(empty)
    expect(withoutOrphans(empty)).toEqual(empty)
    expect(withoutOrphans(localNetwork(graph, 'orphan'))).toEqual(empty)
  })

  it('隐藏孤立节点时保留全部边和分组，不修改原图', () => {
    const filtered = withoutOrphans(graph)
    expect(entryIds(filtered)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(filtered.edges).toEqual(graph.edges)
    expect(filtered.byId.has('owner:p')).toBe(true)
    expect(filtered.neighbors.has('orphan')).toBe(false)
    expect(graph.byId.get('orphan')?.degree).toBe(0)
  })
})
