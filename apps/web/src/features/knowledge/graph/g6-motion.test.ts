/**
 * @file G6 动效生命周期测试
 * @description 用受控画布验证实时力导向、传统弹性联动、漂浮和光点同步，以及隐藏或中断时的资源释放。
 */
import { EventEmitter } from 'node:events'
import type { Graph, GraphData } from '@antv/g6'
import { afterEach, expect, it, vi } from 'vitest'
import { createGraphMotion } from './g6-motion'
import { EXAMPLE_ENTRIES } from './graph-example'
import { buildNetwork } from './graph-model'
import { INTRO_DURATION, LINK_DURATION, MOVE_DURATION } from './graph-motion'
import { DEFAULT_PREFS } from './graph-preferences'
import { drawSignals } from './graph-signals'

vi.mock('./graph-signals', () => ({ drawSignals: vi.fn() }))
vi.mock('@antv/g6', () => ({
  GraphEvent: {
    BEFORE_ANIMATE: 'start',
    AFTER_ANIMATE: 'end',
    BEFORE_TRANSFORM: 'transform',
    AFTER_TRANSFORM: 'transformed',
  },
  NodeEvent: { DRAG_START: 'drag', DRAG: 'move', DRAG_END: 'dropped' },
}))

const frame = {
  network: buildNetwork([], new Map(), []),
  prefs: { ...DEFAULT_PREFS, ambient: true },
  motion: true,
}
const data: GraphData = { nodes: [{ id: 'a', style: { x: 300, y: 210, opacity: 1 } }] }

function setup() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
    setTimeout(() => callback(performance.now()), 16),
  )
  vi.stubGlobal('cancelAnimationFrame', clearTimeout)
  const page = Object.assign(new EventTarget(), { hidden: false })
  vi.stubGlobal('document', page)
  vi.stubGlobal('window', globalThis)
  const box = Object.assign(new EventTarget(), { clientWidth: 600, clientHeight: 400 })
  const layer = { replaceChildren: vi.fn() }
  const points: Record<string, [number, number]> = { a: [40, 50], b: [120, 50] }
  const chart = Object.assign(new EventEmitter(), {
    getElementPosition: vi.fn((id: string) => points[id]),
    translateElementTo: vi.fn(async (positions: typeof points, _animate: boolean) => {
      Object.assign(points, positions)
    }),
    rendered: false,
    getZoom: vi.fn(() => 1),
    setOptions: vi.fn(),
    addEdgeData: vi.fn(),
    draw: vi.fn(async () => {}),
    setData: vi.fn<(data: GraphData) => void>(),
    render: vi.fn(async () => {}),
    getCanvasByViewport: vi.fn(() => [200, 110]),
  })
  const ready = vi.fn()
  const controller = createGraphMotion(
    chart as unknown as Graph,
    box as HTMLElement,
    layer as unknown as HTMLDivElement,
    vi.fn(),
  )
  return { controller, page, chart, box, layer, ready, points }
}

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('重播从当前视口中心展开，筛选仅执行一次布局过渡', async () => {
  const { chart, controller, ready } = setup()
  chart.rendered = true
  await controller.render(data, frame, true, false, ready)
  expect(chart.getCanvasByViewport).toHaveBeenCalledWith([300, 200])
  expect(chart.setData.mock.calls[0]?.[0].nodes?.[0]?.style).toMatchObject({
    x: 224,
    y: 134,
    opacity: 0,
  })
  expect(chart.setData).toHaveBeenLastCalledWith(data)
  expect(chart.setOptions).toHaveBeenLastCalledWith({
    animation: expect.objectContaining({ duration: INTRO_DURATION }),
  })
  expect(ready).toHaveBeenCalledOnce()
  expect(ready.mock.invocationCallOrder[0]).toBeLessThan(chart.render.mock.invocationCallOrder[1]!)
  await controller.render(data, frame, false, true, ready)
  expect(chart.render).toHaveBeenCalledTimes(3)
  expect(chart.setOptions).toHaveBeenLastCalledWith({
    animation: expect.objectContaining({ duration: MOVE_DURATION }),
  })
  controller.destroy()
})

it('节点到达最终位置后才加入连线并渐显，避免低帧率下的线段错位', async () => {
  const { chart, controller, ready } = setup()
  const nodes = [...data.nodes!, { id: 'b', style: { x: 470, y: 310, opacity: 1 } }]
  const edges = [{ id: 'ab', source: 'a', target: 'b' }]
  await controller.render({ nodes, edges }, frame, true, true, ready)
  expect(chart.setData.mock.calls[0]?.[0].edges).toBeUndefined()
  expect(chart.setData).toHaveBeenLastCalledWith({ nodes })
  expect(chart.addEdgeData).toHaveBeenCalledWith(edges)
  expect(chart.addEdgeData.mock.invocationCallOrder[0]).toBeGreaterThan(
    chart.render.mock.invocationCallOrder[1]!,
  )
  expect(chart.setOptions).toHaveBeenLastCalledWith({
    animation: expect.objectContaining({ duration: LINK_DURATION }),
  })
  expect(chart.draw).toHaveBeenCalledOnce()
  controller.destroy()
})

it('关闭动效后直接显示终态，拖拽、缩放和聚焦均不生成光点', async () => {
  const { chart, controller, ready } = setup()
  await controller.render(data, { ...frame, network: pair, motion: false }, true, true, ready)
  expect(chart.render).toHaveBeenCalledOnce()
  expect(chart.setData).toHaveBeenCalledWith(data)
  expect(chart.setOptions).toHaveBeenLastCalledWith({ animation: false })
  chart.emit('drag', { target: { id: 'a' } })
  chart.emit('move')
  chart.emit('dropped')
  chart.emit('transformed')
  controller.highlight('a')
  expect(vi.getTimerCount()).toBe(0)
  expect(chart.translateElementTo).not.toHaveBeenCalled()
  expect(drawSignals).not.toHaveBeenCalled()
  controller.destroy()
})

it('连续缩放时先移除光点，视口稳定后只重绘一次，页面隐藏与卸载时停止', async () => {
  const { chart, controller, page, layer, ready } = setup()
  await controller.render(data, frame, false, false, ready)
  layer.replaceChildren.mockClear()
  chart.emit('transform')
  expect(layer.replaceChildren).toHaveBeenCalledOnce()
  chart.emit('transformed')
  chart.emit('transform')
  vi.runAllTimers()
  expect(drawSignals).toHaveBeenCalledOnce()
  chart.emit('transformed')
  chart.emit('transformed')
  vi.runAllTimers()
  expect(drawSignals).toHaveBeenCalledTimes(2)
  page.hidden = true
  page.dispatchEvent(new Event('visibilitychange'))
  controller.highlight()
  expect(drawSignals).toHaveBeenCalledTimes(2)
  page.hidden = false
  page.dispatchEvent(new Event('visibilitychange'))
  expect(drawSignals).toHaveBeenCalledTimes(3)
  chart.emit('transformed')
  controller.destroy()
  page.dispatchEvent(new Event('visibilitychange'))
  vi.runAllTimers()
  expect(drawSignals).toHaveBeenCalledTimes(3)
})

it('操作中结束当前动画，渲染中被更新取代时不会恢复过时的光点', async () => {
  const { chart, box, controller, ready } = setup()
  const finish = vi.fn()
  const rendering = controller.render(data, frame, false, true, ready)
  chart.emit('start', { animation: { finish } })
  box.dispatchEvent(new Event('pointerdown'))
  controller.interrupt()
  expect(finish).toHaveBeenCalledOnce()
  await rendering
  expect(drawSignals).not.toHaveBeenCalled()
  await controller.render(data, frame, false, false, ready)
  expect(drawSignals).toHaveBeenCalledOnce()
  controller.destroy()
})

const pair = buildNetwork(
  [
    { ...EXAMPLE_ENTRIES[0]!, id: 'a', relatedIds: ['b'] },
    { ...EXAMPLE_ENTRIES[1]!, id: 'b', relatedIds: [] },
  ],
  new Map(),
  ['citation'],
)

it('读取 G6 的画布坐标，稳定按住时休眠，松手复位后再显示光点', async () => {
  const { controller, chart, points, ready } = setup()
  await controller.render(data, { ...frame, network: pair }, false, false, ready)
  chart.emit('drag', { target: { id: 'a' } })
  points.a = [140, 50]
  chart.emit('move')
  vi.runAllTimers()
  expect(controller.dragging()).toBe(true)
  expect(points.a).toEqual([140, 50])
  expect(points.b![0]).toBeGreaterThan(120)
  expect(points.b![0]).toBeLessThan(220)
  expect(chart.translateElementTo).toHaveBeenLastCalledWith({ b: points.b }, false)
  expect(vi.getTimerCount()).toBe(0)
  points.a = [55, 110]
  chart.emit('move')
  vi.advanceTimersByTime(80)
  expect(points.b![1]).toBeGreaterThan(50)
  chart.emit('dropped')
  vi.advanceTimersByTime(110)
  expect(drawSignals).toHaveBeenCalledOnce()
  while (controller.moving() && performance.now() < 3000) vi.advanceTimersToNextTimer()
  vi.advanceTimersByTime(100)
  expect(controller.dragging()).toBe(false)
  expect(points).toEqual({ a: [40, 50], b: [120, 50] })
  expect(drawSignals).toHaveBeenCalledTimes(2)
  controller.destroy()
})

it('两帧间快速拖放仍从指针落点回弹，刷新前复位并取消旧帧', async () => {
  const { controller, chart, points, ready } = setup()
  await controller.render(data, { ...frame, network: pair }, false, false, ready)
  chart.emit('drag', { target: { id: 'a' } })
  points.a = [160, 50]
  chart.emit('dropped')
  vi.advanceTimersByTime(32)
  expect(points.a[0]).toBeGreaterThan(40)
  expect(points.a[0]).toBeLessThan(160)
  expect(points.b![0]).toBeGreaterThan(120)
  controller.interrupt()
  expect(points).toEqual({ a: [40, 50], b: [120, 50] })
  expect(vi.getTimerCount()).toBe(0)
  controller.destroy()
})

it('触摸取消后可正常回弹，卸载后不再提交坐标', async () => {
  const { controller, chart, points, box, ready } = setup()
  await controller.render(data, { ...frame, network: pair }, false, false, ready)
  chart.emit('drag', { target: { id: 'a' } })
  points.a = [150, 40]
  box.dispatchEvent(new Event('pointercancel'))
  while (controller.moving() && performance.now() < 3000) vi.advanceTimersToNextTimer()
  expect(points.a).toEqual([40, 50])
  chart.emit('drag', { target: { id: 'b' } })
  points.b = [200, 60]
  chart.emit('move')
  controller.destroy()
  chart.translateElementTo.mockClear()
  vi.runAllTimers()
  expect(chart.translateElementTo).not.toHaveBeenCalled()
})

it('空闲时各自浮动，焦点保持静止，光点不随帧重复创建', async () => {
  const { controller, chart, points, ready } = setup()
  const sync = vi.fn()
  vi.mocked(drawSignals).mockReturnValueOnce(sync)
  await controller.render(data, { ...frame, network: pair }, false, false, ready)
  vi.advanceTimersByTime(1400)
  expect(drawSignals).toHaveBeenCalledOnce()
  expect(sync).toHaveBeenCalledTimes(chart.translateElementTo.mock.calls.length)
  expect(sync).toHaveBeenCalled()
  const a = [...points.a!],
    b = [...points.b!]
  expect(a).not.toEqual([40, 50])
  expect(b).not.toEqual([120, 50])
  expect(a[1]).not.toEqual(b[1])
  controller.highlight('a')
  vi.advanceTimersByTime(1250)
  expect(points.a).toEqual(a)
  expect(points.b).not.toEqual(b)
  controller.highlight()
  vi.advanceTimersByTime(1000)
  expect(points.a).not.toEqual(a)
  controller.interrupt()
  expect(points).toEqual({ a: [40, 50], b: [120, 50] })
  expect(vi.getTimerCount()).toBe(0)
  controller.destroy()
})

it('持续运行不会离开基准布局，缩放限制屏幕位移，隐藏暂停且返回时无跳跃', async () => {
  const { controller, page, chart, points, ready } = setup()
  await controller.render(data, { ...frame, network: pair }, false, false, ready)
  for (let i = 0; i < 60; i++) {
    vi.advanceTimersByTime(1000)
    expect(Math.abs(points.a![0] - 40)).toBeLessThanOrEqual(3.3)
    expect(Math.abs(points.b![1] - 50)).toBeLessThanOrEqual(4.4)
  }
  const before = [...points.a!]
  page.hidden = true
  page.dispatchEvent(new Event('visibilitychange'))
  expect(vi.getTimerCount()).toBe(0)
  vi.advanceTimersByTime(60000)
  expect(points.a).toEqual(before)
  page.hidden = false
  page.dispatchEvent(new Event('visibilitychange'))
  vi.advanceTimersByTime(60)
  expect(Math.abs(points.a![0] - before[0]!)).toBeLessThan(0.5)
  chart.emit('transform')
  expect(vi.getTimerCount()).toBe(0)
  chart.getZoom.mockReturnValue(4)
  chart.emit('transformed')
  vi.advanceTimersByTime(4200)
  expect(Math.abs(points.a![1] - 50) * 4).toBeLessThan(4.5)
  controller.destroy()
  expect(vi.getTimerCount()).toBe(0)
})

it('从漂浮落点拖动时暂停浮动，弹回该点后再继续，切换布局时恢复最初坐标', async () => {
  const { controller, chart, points, ready } = setup()
  await controller.render(data, { ...frame, network: pair }, false, false, ready)
  vi.advanceTimersByTime(1000)
  const before = structuredClone(points)
  chart.emit('drag', { target: { id: 'a' } })
  points.a = [180, 45]
  chart.emit('move')
  vi.advanceTimersByTime(500)
  expect(points.a).toEqual([180, 45])
  chart.emit('dropped')
  while (controller.moving() && performance.now() < 4000) vi.advanceTimersToNextTimer()
  expect(points).toEqual(before)
  vi.advanceTimersByTime(700)
  expect(points).not.toEqual(before)
  controller.interrupt()
  expect(points).toEqual({ a: [40, 50], b: [120, 50] })
  controller.destroy()
})

it('默认同步绘制边和节点，首屏在后台时等待可见，再继续求解并休眠', async () => {
  const { controller, chart, ready, page } = setup()
  page.hidden = true
  const edges = [{ id: 'ab', source: 'a', target: 'b' }]
  const initial = { nodes: [{ id: 'a' }, { id: 'b' }], edges }
  await controller.render(
    initial,
    { ...frame, network: pair, prefs: DEFAULT_PREFS },
    true,
    true,
    ready,
  )
  expect(chart.setData).toHaveBeenCalledWith(initial)
  expect(chart.render).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
  page.hidden = false
  page.dispatchEvent(new Event('visibilitychange'))
  expect(controller.moving()).toBe(true)
  vi.advanceTimersByTime(3000)
  expect(chart.translateElementTo).toHaveBeenCalled()
  expect(controller.moving()).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
  expect(drawSignals).not.toHaveBeenCalled()
  controller.destroy()
})

it('默认模式松手后保留力平衡产生的新落点，重新拖动时可再次激活', async () => {
  const { controller, chart, ready, points } = setup()
  await controller.render(
    data,
    { ...frame, network: pair, prefs: DEFAULT_PREFS },
    false,
    false,
    ready,
  )
  chart.emit('drag', { target: { id: 'a' } })
  points.a = [230, 160]
  chart.emit('move')
  vi.advanceTimersByTime(330)
  expect(points.a).toEqual([230, 160])
  expect(points.b).not.toEqual([120, 50])
  chart.emit('dropped')
  expect(controller.dragging()).toBe(false)
  expect(controller.moving()).toBe(true)
  vi.advanceTimersByTime(3000)
  expect(points.a).not.toEqual([40, 50])
  expect(points.a).not.toEqual([230, 160])
  expect(controller.moving()).toBe(false)
  chart.emit('drag', { target: { id: 'b' } })
  expect(controller.dragging()).toBe(true)
  controller.destroy()
  chart.translateElementTo.mockClear()
  // d3-timer 在停止后的下一帧清空调度队列，期间不应再写入已销毁的画布。
  vi.advanceTimersByTime(50)
  expect(chart.translateElementTo).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})
