/**
 * @file 知识图谱光点跟随测试
 * @description 用可移动的画布端点验证光环和光路的投影、短边遮挡及恢复，确保漂浮时复用已有动画元素。
 */
import type { Graph } from '@antv/g6'
import { afterEach, expect, it, vi } from 'vitest'
import { EXAMPLE_ENTRIES } from './graph-example'
import { buildNetwork } from './graph-model'
import { DEFAULT_PREFS } from './graph-preferences'
import { drawSignals } from './graph-signals'

function span() {
  const vars = new Map<string, string>()
  return {
    vars,
    style: {
      translate: '',
      visibility: '',
      setProperty: (key: string, value: string) => vars.set(key, value),
    },
  }
}

function setup(motion = true) {
  const page = { hidden: false, createElement: vi.fn(span) }
  vi.stubGlobal('document', page)
  const children: ReturnType<typeof span>[] = []
  const layer = {
    classList: { toggle: vi.fn() },
    replaceChildren: () => {
      children.length = 0
    },
    append: (child: ReturnType<typeof span>) => children.push(child),
  }
  const points: Record<string, [number, number]> = { a: [10, 20], b: [110, 20] }
  const chart = {
    getZoom: () => 1,
    getElementPosition: vi.fn((id: string) => points[id]),
    getViewportByCanvas: ([x, y]: [number, number]) => [x + 5, y - 2],
  }
  const network = buildNetwork(
    [
      { ...EXAMPLE_ENTRIES[0]!, id: 'a', relatedIds: ['b'] },
      { ...EXAMPLE_ENTRIES[1]!, id: 'b', relatedIds: [] },
    ],
    new Map(),
    ['citation'],
  )
  const sync = drawSignals(
    layer as unknown as HTMLDivElement,
    chart as unknown as Graph,
    { network, prefs: DEFAULT_PREFS, motion },
    'a',
  )
  return { page, children, points, chart, sync }
}

afterEach(() => vi.unstubAllGlobals())

it('光环和光路跟随漂浮位置，复用元素且每帧只投影一次共享端点', () => {
  const { children, points, chart, page, sync } = setup()
  const ring = children[0]!,
    dot = children[1]!
  expect(ring.style.translate).toBe('15px 18px')
  expect(dot.vars.get('--kg-angle')).toBe('0rad')
  const before = parseFloat(dot.vars.get('--kg-travel')!)
  points.a = [13, 24]
  points.b = [13, 134]
  sync()
  expect(children[0]).toBe(ring)
  expect(children[1]).toBe(dot)
  expect(page.createElement).toHaveBeenCalledTimes(2)
  expect(chart.getElementPosition).toHaveBeenCalledTimes(4)
  expect(ring.style.translate).toBe('18px 22px')
  expect(dot.style.translate.startsWith('18px ')).toBe(true)
  expect(parseFloat(dot.vars.get('--kg-angle')!)).toBeCloseTo(Math.PI / 2)
  expect(parseFloat(dot.vars.get('--kg-travel')!)).toBeCloseTo(before + 10)
})

it('端点重合或坐标不可用时暂时隐藏光点，拉开距离后复用原光点', () => {
  const { children, points, sync } = setup()
  const dot = children[1]!
  points.b = [10, 20]
  sync()
  expect(dot.style.visibility).toBe('hidden')
  points.a = [NaN, 20]
  sync()
  expect(children[0]!.style.visibility).toBe('hidden')
  expect(dot.style.visibility).toBe('hidden')
  points.a = [60, 20]
  sync()
  expect(children[1]).toBe(dot)
  expect(dot.style.visibility).toBe('')
  expect(children[0]!.style.visibility).toBe('')
})

it('关闭动效或页面隐藏时不读取画布', () => {
  const off = setup(false)
  off.sync()
  expect(off.children).toHaveLength(0)
  expect(off.chart.getElementPosition).not.toHaveBeenCalled()
  const { page, chart, sync } = setup()
  chart.getElementPosition.mockClear()
  page.hidden = true
  sync()
  expect(chart.getElementPosition).not.toHaveBeenCalled()
})
