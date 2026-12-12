/**
 * @file G6 缩放文字淡出测试
 * @description 模拟 G6 的复合标签、避让结果和变换事件，验证缩放阈值、焦点可见性及释放行为。
 */
import { EventEmitter } from 'node:events'
import type { Graph } from '@antv/g6'
import { afterEach, expect, it, vi } from 'vitest'
import { compareLabels, createGraphLabels } from './g6-labels'
import { EXAMPLE_ENTRIES } from './graph-example'
import { buildNetwork } from './graph-model'
import { DEFAULT_PREFS } from './graph-preferences'

const SceneLabel = vi.hoisted(
  () =>
    class {
      parentElement: { id: string }
      style = { opacity: 1, backgroundOpacity: 0.75, visibility: 'visible' }
      text = { style: { opacity: 1, visibility: 'visible' } }
      background = { style: { opacity: 0.75, visibility: 'visible' } }
      constructor(id: string) {
        this.parentElement = { id }
      }
      getShape(part: 'text' | 'background') {
        return this[part]
      }
    },
)
vi.mock('@antv/g6', () => ({
  GraphEvent: { AFTER_TRANSFORM: 'transform', BEFORE_ANIMATE: 'animate', AFTER_DRAW: 'draw' },
  Label: SceneLabel,
}))

const network = buildNetwork(EXAMPLE_ENTRIES.slice(0, 2), new Map(), [])
function setup() {
  vi.useFakeTimers()
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
    setTimeout(callback, 16),
  )
  vi.stubGlobal('cancelAnimationFrame', clearTimeout)
  const first = new SceneLabel('0')
  const second = new SceneLabel('1')
  const outside = new SceneLabel('outside')
  const scene = { getElementsByClassName: vi.fn(() => [first, second, outside]) }
  const chart = Object.assign(new EventEmitter(), {
    getZoom: vi.fn(() => 1),
    getCanvas: () => ({ document: scene }),
  })
  const fail = vi.fn()
  const controller = createGraphLabels(chart as unknown as Graph, fail)
  return { first, second, outside, scene, chart, fail, controller }
}
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('小图拖动后名称相遇时，优先显示焦点名称，移开后恢复分组优先', () => {
  const small = buildNetwork(EXAMPLE_ENTRIES.slice(0, 2), new Map(), ['kind'])
  const group = small.nodes.find(node => node.group)!.id
  expect(compareLabels(small, undefined, '0', group)).toBe(1)
  expect(compareLabels(small, '0', '0', group)).toBe(-1)
  expect(compareLabels(small, '0', group, '0')).toBe(1)
  expect(compareLabels(small, '0', '0', '0')).toBe(0)
})

it('按缩放比例渐隐文字与底色，变换时只在每帧处理一次，无关图形不受影响', () => {
  const { first, outside, scene, chart, controller } = setup()
  controller.update(network, DEFAULT_PREFS)
  expect(first.text.style.opacity).toBe(1)
  chart.getZoom.mockReturnValue(0.725)
  chart.emit('transform')
  chart.emit('transform')
  vi.runAllTimers()
  expect(first.text.style.opacity).toBeCloseTo(0.5)
  expect(first.background.style.opacity).toBeCloseTo(0.375)
  expect(chart.getZoom).toHaveBeenCalledTimes(2)
  chart.getZoom.mockReturnValue(0.45)
  chart.emit('transform')
  vi.runAllTimers()
  expect(first.text.style.opacity).toBe(0)
  expect(first.background.style.opacity).toBe(0)
  expect(outside.text.style.opacity).toBe(1)
  expect(scene.getElementsByClassName).toHaveBeenCalledOnce()
  chart.getZoom.mockReturnValue(1.2)
  chart.emit('transform')
  vi.runAllTimers()
  expect(first.text.style.opacity).toBe(1)
  controller.destroy()
})

it('焦点名称不被缩放和避让隐藏，移开焦点后恢复 G6 的避让结果', () => {
  const { first, second, chart, controller } = setup()
  chart.getZoom.mockReturnValue(0.3)
  first.style.visibility = 'hidden'
  first.text.style.visibility = 'hidden'
  controller.update(network, DEFAULT_PREFS)
  controller.highlight('0')
  expect(first.text.style).toEqual({ opacity: 1, visibility: 'visible' })
  expect(second.text.style.opacity).toBe(0)
  first.text.style.visibility = 'hidden'
  chart.emit('draw')
  vi.runAllTimers()
  expect(first.text.style.visibility).toBe('visible')
  controller.highlight('1')
  expect(first.text.style).toEqual({ opacity: 0, visibility: 'hidden' })
  expect(second.text.style.opacity).toBe(1)
  controller.highlight()
  expect(second.text.style.opacity).toBe(0)
  controller.destroy()
})

it('G6 写回原始样式后在动画首帧前和结束时立即隐藏其他名称', () => {
  const { first, second, chart, controller } = setup()
  chart.getZoom.mockReturnValue(0.41)
  controller.update(network, DEFAULT_PREFS)
  controller.highlight('0')
  for (const phase of ['animate', 'draw']) {
    second.text.style = { opacity: 1, visibility: 'visible' }
    second.background.style = { opacity: 0.75, visibility: 'visible' }
    chart.emit(phase)
    expect(first.text.style).toEqual({ opacity: 1, visibility: 'visible' })
    expect(second.text.style).toEqual({ opacity: 0, visibility: 'hidden' })
    expect(second.background.style).toEqual({ opacity: 0, visibility: 'hidden' })
  }
  controller.destroy()
})

it('淡出阈值为零时清晰显示，禁用名称后不再访问画布，销毁时撤销待处理事件', () => {
  const { first, scene, chart, controller } = setup()
  chart.getZoom.mockReturnValue(0.4)
  controller.update(network, DEFAULT_PREFS)
  controller.update(network, { ...DEFAULT_PREFS, textFade: 0 })
  expect(first.text.style.opacity).toBe(1)
  controller.update(network, { ...DEFAULT_PREFS, labels: false })
  expect(scene.getElementsByClassName).toHaveBeenCalledTimes(2)
  chart.emit('transform')
  expect(vi.getTimerCount()).toBe(0)
  controller.update(network, DEFAULT_PREFS)
  controller.highlight('0')
  chart.emit('transform')
  controller.destroy()
  expect(vi.getTimerCount()).toBe(0)
  expect(chart.listenerCount('transform')).toBe(0)
  expect(chart.listenerCount('animate')).toBe(0)
  expect(chart.listenerCount('draw')).toBe(0)
})
