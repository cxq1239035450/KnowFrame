/**
 * @file 知识图谱时间序列测试
 * @description 检查回放顺序、各帧真实可见的关系与分组计数、局部图范围和大图帧数上限。
 */
import { describe, expect, it } from 'vitest'
import { EXAMPLE_ENTRIES, EXAMPLE_NAMES } from './graph-example'
import { buildNetwork, localNetwork, type Network } from './graph-model'
import { timelineSteps } from './graph-timelapse'

const graph = buildNetwork(
  [
    { ...EXAMPLE_ENTRIES[0]!, id: 'last', createdAt: '2026-02-03T00:00:00Z', profileId: 'later' },
    {
      ...EXAMPLE_ENTRIES[0]!,
      id: 'middle',
      createdAt: '2026-02-02T00:00:00Z',
      relatedIds: ['first'],
    },
    {
      ...EXAMPLE_ENTRIES[0]!,
      id: 'first',
      createdAt: '2026-02-01T00:00:00Z',
      updatedAt: '2026-04-01T00:00:00Z',
      relatedIds: ['middle', 'last'],
    },
  ],
  EXAMPLE_NAMES,
  ['owner', 'citation'],
)

function entries(frame: Network): string[] {
  return frame.nodes.filter(node => node.entry).map(node => node.id)
}

describe('知识图谱时间序列', () => {
  it('按创建时间揭示，不提前显示未来条目、分组或指向它们的边', () => {
    const original = structuredClone(graph)
    const frames = timelineSteps(graph)
    expect(frames).toHaveLength(3)
    const first = frames[0]!
    const middle = frames[1]!
    expect([...first.byId.keys()]).toEqual(['first', 'owner:outdoor'])
    expect(first.byId.get('owner:outdoor')?.degree).toBe(1)
    expect(first.neighbors.get('first')).toEqual(new Set(['owner:outdoor']))
    expect(first.edges).toHaveLength(1)
    expect(middle.byId.get('owner:outdoor')?.degree).toBe(2)
    expect(middle.edges.filter(edge => edge.relation === 'citation')).toEqual([
      { source: 'middle', target: 'first', relation: 'citation' },
      { source: 'first', target: 'middle', relation: 'citation' },
    ])
    expect(middle.neighbors.get('first')).toEqual(new Set(['middle', 'owner:outdoor']))
    expect(frames.at(-1)).toBe(graph)
    expect(graph).toEqual(original)
  })

  it('局部图只回放当前可见的知识，保留原有连接范围', () => {
    const local = localNetwork(graph, 'owner:outdoor')
    const frames = timelineSteps(local)
    expect(frames).toHaveLength(2)
    expect(frames.every(frame => !frame.byId.has('last'))).toBe(true)
    expect(frames.at(-1)).toBe(local)
  })

  it('空图无播放帧，孤立条目只有完整帧', () => {
    expect(timelineSteps(buildNetwork([], EXAMPLE_NAMES, []))).toEqual([])
    const single = buildNetwork(EXAMPLE_ENTRIES.slice(0, 1), EXAMPLE_NAMES, [])
    expect(timelineSteps(single)).toEqual([single])
  })

  it('同时间按输入顺序渐进，大图均分为不超过 30 帧且无缺失', () => {
    const records = Array.from({ length: 160 }, (_, id) => ({
      ...EXAMPLE_ENTRIES[0]!,
      id: String(id),
    }))
    const full = buildNetwork(records, EXAMPLE_NAMES, ['owner'])
    const frames = timelineSteps(full)
    expect(frames).toHaveLength(30)
    let previous = 0
    for (const frame of frames) {
      const ids = entries(frame)
      expect([5, 6]).toContain(ids.length - previous)
      expect(ids).toEqual(records.slice(0, ids.length).map(entry => entry.id))
      expect(frame.byId.get('owner:outdoor')?.degree).toBe(ids.length)
      previous = ids.length
    }
    expect(frames.at(-1)).toBe(full)
  })
})
