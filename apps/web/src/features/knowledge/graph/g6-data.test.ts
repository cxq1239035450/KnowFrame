/**
 * @file G6 节点、连线与视口偏好测试
 * @description 确保引用与分组区分、交互只高亮邻居、画布缩写不污染知识标题，及不合法的本地偏好可以恢复。
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { highlightStates, toGraphData } from './g6-data'
import { EXAMPLE_ENTRIES, EXAMPLE_NAMES } from './graph-example'
import { nodeTitle, positionNodes } from './graph-layout'
import { buildNetwork, RELATION_KEYS } from './graph-model'
import { DEFAULT_PREFS, readPreferences, savePreferences } from './graph-preferences'

const graph = buildNetwork(EXAMPLE_ENTRIES, EXAMPLE_NAMES, RELATION_KEYS)
const data = toGraphData(graph, 760, 500, DEFAULT_PREFS)
describe('G6 数据映射', () => {
  it('保留所有条目与分组，只有真实引用绘制箭头', () => {
    expect(data.nodes).toHaveLength(graph.nodes.length)
    expect(data.edges).toHaveLength(graph.edges.length)
    const ids = data.edges?.map(edge => edge.id)
    expect(new Set(ids).size).toBe(ids?.length)
    graph.edges.forEach((edge, i) => {
      const style = data.edges?.[i]?.style
      expect(style?.endArrow).toBe(edge.relation === 'citation')
      expect(style?.lineDash).toEqual(edge.relation === 'site' ? [5, 4] : [])
    })
    const hidden = toGraphData(graph, 760, 500, { ...DEFAULT_PREFS, labels: false, arrows: false })
    expect(hidden.edges?.some(edge => edge.style?.endArrow)).toBe(false)
    expect(hidden.nodes?.every(node => node.style?.label === false)).toBe(true)
  })
  it('分组和成员使用同一自定义颜色，节点与连线可缩放', () => {
    const next = toGraphData(graph, 760, 500, {
      ...DEFAULT_PREFS,
      nodeSize: 150,
      lineWidth: 150,
      colors: { ...DEFAULT_PREFS.colors, enterprise: '#234abc' },
    })
    for (const id of ['0', 'kind:enterprise']) {
      const node = next.nodes?.find(n => n.id === id)
      expect(node?.style?.fill).toBe('#234abc')
      expect(node?.style?.size).toBeGreaterThan(
        Number(data.nodes?.find(n => n.id === id)?.style?.size),
      )
    }
    expect(next.edges?.[0]?.style?.lineWidth).toBeGreaterThan(
      Number(data.edges?.[0]?.style?.lineWidth),
    )
  })
  it('邻接高亮和取消高亮覆盖节点与边', () => {
    const states = highlightStates(graph, '15')
    expect(states['15']).toEqual(['pointed'])
    expect(states['13']).toEqual(['nearby'])
    expect(states['0']).toEqual(['muted'])
    expect(Object.values(states).filter(s => s.includes('lit'))).toHaveLength(
      graph.neighbors.get('15')?.size ?? 0,
    )
    expect(Object.values(highlightStates(graph)).every(s => !s.length)).toBe(true)
  })
  it('调整力参数时坐标改变且所有节点仍在画布内', () => {
    const initial = positionNodes(graph, 650, 420)
    for (const key of ['repulsion', 'gravity', 'distance']) {
      const next = positionNodes(graph, 650, 420, { ...DEFAULT_PREFS, [key]: 60 })
      expect(next).not.toEqual(initial)
      for (const point of next.values()) {
        expect(Math.abs(point.x)).toBeLessThan(325)
        expect(Math.abs(point.y)).toBeLessThan(210)
      }
    }
  })
  it('长标题在画布上保留采集主题与日期，原始名称不变', () => {
    const label = '露营 · YouTube Shorts · 美国 · English 选题 2026-12-07'
    const node = { ...graph.byId.get('9')!, label }
    expect(nodeTitle(node, 700, 12)).toBe('露营 · 选题 12-07')
    expect(node.label).toBe(label)
  })
})

describe('图谱视觉偏好', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('仅持久化合法设置，无效 JSON、非法值与禁用存储时回退默认设置', () => {
    let value = ''
    const settings = { ...DEFAULT_PREFS, dark: true, gravity: 175, linkStrength: 10, textFade: 200 }
    vi.stubGlobal('localStorage', {
      getItem: () => value,
      setItem: (_key: string, v: string) => {
        value = v
      },
    })
    savePreferences(settings)
    expect(readPreferences()).toEqual(settings)
    for (const bad of [
      '{',
      JSON.stringify({ ...settings, nodeSize: -20 }),
      JSON.stringify({ ...settings, ambient: 'true' }),
      JSON.stringify({ ...settings, linkStrength: 9 }),
      JSON.stringify({ ...settings, linkStrength: 251 }),
      JSON.stringify({ ...settings, textFade: -1 }),
      JSON.stringify({ ...settings, textFade: 201 }),
      JSON.stringify({ ...settings, colors: {} }),
    ]) {
      value = bad
      expect(readPreferences()).toEqual(DEFAULT_PREFS)
    }
    vi.stubGlobal('localStorage', undefined)
    expect(readPreferences()).toEqual(DEFAULT_PREFS)
    expect(() => savePreferences(settings)).not.toThrow()
  })
})
