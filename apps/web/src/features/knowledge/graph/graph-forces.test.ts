/**
 * @file 实时图谱力导向测试
 * @description 核对松手后重新平衡、拖动约束、参数响应和不同帧率下的稳定性，不修改条目或引用。
 */
import { expect, it } from 'vitest'
import { EXAMPLE_ENTRIES } from './graph-example'
import { createForces } from './graph-forces'
import { buildNetwork } from './graph-model'
import { DEFAULT_PREFS } from './graph-preferences'
import type { GraphSpring } from './graph-spring'

const network = buildNetwork(
  ['a', 'b', 'c', 'd'].map((id, i) => ({ ...EXAMPLE_ENTRIES[i]!, id, relatedIds: i ? ['a'] : [] })),
  new Map(),
  ['citation'],
)
const start = { a: [360, 240], b: [240, 240], c: [400, 140], d: [380, 350] } as const
function make(prefs = DEFAULT_PREFS) {
  return createForces(network, prefs, 720, 480, key => {
    const [x, y] = start[key as keyof typeof start]
    return { x, y }
  })
}
function settle(model: GraphSpring, fps = 60) {
  let result = model.step(1 / fps)
  for (let i = 0; i < fps * 4 && !result.settled; i++) result = model.step(1 / fps)
  expect(result.settled).toBe(true)
  return result.positions
}
it('按住时 G6 独占主节点，邻居受牵引，松手后在当前布局重新平衡', () => {
  const original = structuredClone(network.edges)
  const model = make()
  const home = settle(model)
  model.grab('a')
  const held = { x: 520, y: 300 }
  for (let i = 0; i < 34; i++) model.step(1 / 60, held)
  const moving = model.step(1 / 60, held)
  expect(moving.positions.a).toBeUndefined()
  expect(moving.positions.b).not.toEqual(home.b)
  const released = model.step(1 / 60)
  expect(released.settled).toBe(false)
  expect(released.positions.a![0]).toBeGreaterThan(home.a![0])
  const next = settle(model)
  expect(next).not.toEqual(home)
  expect(model.step(1 / 60).positions).toEqual(next)
  expect(network.edges).toEqual(original)
})
it('30 到 120 帧的模拟最终得到一致的稳定布局', () => {
  const baseline = settle(make(), 60)
  for (const fps of [30, 120]) expect(settle(make(), fps)).toEqual(baseline)
})
it.each(['gravity', 'repulsion', 'linkStrength', 'distance'] as const)(
  '调整 %s 可影响达到平衡后的布局',
  key => {
    const initial = settle(make())
    const next = settle(make({ ...DEFAULT_PREFS, [key]: 45 }))
    expect(next).not.toEqual(initial)
    for (const [x, y] of Object.values(next)) {
      expect(x).toBeGreaterThan(0)
      expect(x).toBeLessThan(720)
      expect(y).toBeGreaterThan(0)
      expect(y).toBeLessThan(480)
    }
  },
)
