/**
 * @file 知识图谱节点弹性联动测试
 * @description 用固定时间步模拟拖动与释放，验证跟随范围、衰减、连续回弹和中断后的精确复位。
 */
import { describe, expect, it } from 'vitest'
import { EXAMPLE_ENTRIES } from './graph-example'
import { buildNetwork } from './graph-model'
import { createSpring } from './graph-spring'

const entry = (id: string, ...relatedIds: string[]) => ({ ...EXAMPLE_ENTRIES[0]!, id, relatedIds })
const graph = buildNetwork(
  [entry('a', 'b'), entry('b', 'a'), entry('c', 'b', 'd'), entry('d'), entry('orphan')],
  new Map(),
  ['citation'],
)
const origins: Record<string, [number, number]> = {
  a: [210.5, 120.25],
  b: [80.5, 185.25],
  c: [-40.5, 245.25],
  d: [-130, 285],
  orphan: [520, 305],
}
const read = (id: string) => {
  const [x, y] = origins[id]!
  return { x, y }
}
const held = { x: 300.5, y: 60.25 }
const dt = 1 / 60
const home = { a: origins.a, b: origins.b, c: origins.c }

describe('节点弹性联动', () => {
  it('双向引用不重复牵引，反向连接的二跳节点跟随较弱，三跳和孤立节点不参与', () => {
    const spring = createSpring(graph, 'a', read)
    for (let i = 0; i < 30; i++) spring.step(dt, held)
    const { positions } = spring.step(dt, held)
    expect(Object.keys(positions).sort()).toEqual(['b', 'c'])
    const [bx, by] = positions.b!
    const [cx, cy] = positions.c!
    expect(bx - read('b').x).toBeGreaterThan(cx - read('c').x)
    expect(cx).toBeGreaterThan(read('c').x)
    expect(by).toBeLessThan(read('b').y)
    expect(cy).toBeLessThan(read('c').y)
    expect(spring.restore()).toEqual(home)
  })

  it.each([30, 60, 120])('每秒 %i 帧下松手后仍有位移，最终全部回到原位', fps => {
    const spring = createSpring(graph, 'a', read)
    const step = 1 / fps
    for (let i = 0; i < fps / 2; i++) spring.step(step, held)
    let frame = spring.step(step)
    expect(frame.settled).toBe(false)
    expect(frame.positions.a![0]).toBeGreaterThan(read('a').x)
    expect(frame.positions.b![0]).toBeGreaterThan(read('b').x)
    for (let i = 0; i < 3 * fps && !frame.settled; i++) frame = spring.step(step)
    expect(frame.settled).toBe(true)
    expect(frame.positions).toEqual(home)
  })

  it('回弹中途停止可立即复位，再次拖动不累积偏移', () => {
    const spring = createSpring(graph, 'a', read)
    spring.step(dt, held)
    spring.step(dt)
    const restored = spring.restore()
    expect(restored).toEqual(home)
    const next = createSpring(graph, 'a', id => {
      const [x, y] = restored[id]!
      return { x, y }
    })
    next.step(dt, { x: 180, y: 165 })
    expect(next.restore()).toEqual(home)
  })

  it('回弹中抓住另一节点时继承当前位移，仍回到最初布局', () => {
    const spring = createSpring(graph, 'a', read)
    for (let i = 0; i < 10; i++) spring.step(dt, held)
    const midway = spring.step(dt)
    spring.grab('b')
    const [x, y] = midway.positions.b!
    const next = spring.step(0, { x, y })
    expect(next.positions.a).toEqual(midway.positions.a)
    expect(next.positions.b).toBeUndefined()
    spring.step(dt, { x: x + 80, y })
    let released = spring.step(dt)
    for (let i = 0; i < 180 && !released.settled; i++) released = spring.step(dt)
    expect(released.positions).toEqual({ ...home, d: origins.d })
  })

  it('拖动孤立条目时仅被拖动节点回弹', () => {
    const spring = createSpring(graph, 'orphan', read)
    expect(spring.step(dt, held).positions).toEqual({})
    const released = spring.step(dt)
    expect(released.settled).toBe(false)
    expect(Object.keys(released.positions)).toEqual(['orphan'])
    expect(spring.restore()).toEqual({ orphan: origins.orphan })
  })
})
