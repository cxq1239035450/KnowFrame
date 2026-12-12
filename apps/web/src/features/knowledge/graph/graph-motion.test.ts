/**
 * @file 知识图谱入场与关系动效测试
 * @description 验证入场坐标不修改终态，流光只连接实际邻居，且不会将被引用解释为反向引用。
 */
import { describe, expect, it } from 'vitest'
import { toGraphData } from './g6-data'
import { EXAMPLE_ENTRIES, EXAMPLE_NAMES } from './graph-example'
import { buildNetwork, RELATION_KEYS } from './graph-model'
import { introData, signalPaths } from './graph-motion'
import { DEFAULT_PREFS } from './graph-preferences'

const network = buildNetwork(EXAMPLE_ENTRIES, EXAMPLE_NAMES, RELATION_KEYS)

describe('入场与重播', () => {
  it('相对视口中心收拢条目和分组，不改变最终布局与连线', () => {
    const data = toGraphData(network, 760, 500, DEFAULT_PREFS)
    const before = structuredClone(data)
    const seed = introData(data, { x: 280, y: 145 })
    expect(seed.nodes?.map(n => n.id)).toEqual(data.nodes?.map(n => n.id))
    seed.nodes?.forEach(({ id, style }, i) => {
      const target = data.nodes![i]!.style!
      const fraction = network.byId.get(id)?.group ? 0.55 : 0.24
      expect(style?.x).toBeCloseTo(280 + (Number(target.x) - 280) * fraction)
      expect(style?.y).toBeCloseTo(145 + (Number(target.y) - 145) * fraction)
      expect(style?.opacity).toBe(0)
      expect(target.opacity).toBe(1)
    })
    expect(seed.edges).toBeUndefined()
    expect(data).toEqual(before)
  })

  it('无位置时回退到中心，孤立条目没有流光', () => {
    const seed = introData({ nodes: [{ id: 'a' }] }, { x: 12, y: 34 })
    expect(seed.nodes?.[0]?.style).toEqual({ x: 12, y: 34, opacity: 0 })
    expect(signalPaths(buildNetwork(EXAMPLE_ENTRIES, EXAMPLE_NAMES, []))).toEqual([])
  })
})

describe('关系流光', () => {
  it('即使选中被引条目，引用光点也与箭头同向', () => {
    const edge = network.edges.find(e => e.relation === 'citation')!
    const citation = { ...network, edges: [edge] }
    for (const active of [undefined, edge.source, edge.target]) {
      expect(signalPaths(citation, active)).toEqual([
        { from: edge.source, to: edge.target, colorId: edge.source },
      ])
    }
  })
  it('沿分组归属关系从焦点向外移动，无关边不显示', () => {
    const edge = network.edges.find(e => e.relation === 'kind')!
    const item = edge.source
    const group = edge.target
    expect(signalPaths(network, item)).toContainEqual({ from: item, to: group, colorId: item })
    expect(signalPaths(network, group)).toContainEqual({ from: group, to: item, colorId: item })
    expect(signalPaths(network, 'missing')).toEqual([])
    for (const { from, to } of signalPaths(network, item)) {
      expect([from, to]).toContain(item)
      expect(network.neighbors.get(from)?.has(to)).toBe(true)
    }
  })
  it('密集分组下限制光点数量，采样不重复', () => {
    const dense = buildNetwork(
      EXAMPLE_ENTRIES.slice(0, 14).map(entry => ({
        ...entry,
        profileId: 'example',
      })),
      new Map([['example', '示例企业']]),
      ['owner'],
    )
    expect(signalPaths(dense)).toHaveLength(3)
    const paths = signalPaths(dense, 'owner:example')
    expect(paths).toHaveLength(10)
    expect(new Set(paths.map(p => p.to)).size).toBe(10)
  })
})
