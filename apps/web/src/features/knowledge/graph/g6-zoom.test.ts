/**
 * @file 图谱滚轮缩放测试
 * @description 确认连续滚动合并到同一目标，使用指针相对坐标，取消后无旧帧写入。
 */
import { afterEach, expect, it, vi } from 'vitest'
import type { Graph } from '@antv/g6'
import { createGraphZoom } from './g6-zoom'

function setup(motion: boolean) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }))
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) =>
    setTimeout(() => fn(performance.now()), 16),
  )
  vi.stubGlobal('cancelAnimationFrame', clearTimeout)
  const element = Object.assign(new EventTarget(), {
    getBoundingClientRect: () => ({ left: 150, top: 100, height: 450 }),
  })
  let value = 1
  const chart = {
    rendered: true,
    getZoom: () => value,
    zoomTo: vi.fn(async (next: number) => {
      value = next
    }),
  }
  const handler = createGraphZoom(
    chart as unknown as Graph,
    element as unknown as HTMLElement,
    () => motion,
    vi.fn(),
  )
  const scroll = (deltaY: number) =>
    element.dispatchEvent(
      Object.assign(new Event('wheel', { cancelable: true }), {
        deltaMode: 0,
        deltaY,
        clientX: 400,
        clientY: 250,
      }),
    )
  return { chart, handler, scroll }
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
it('滚轮指针固定，分帧逼近累计目标，更新布局后终止', () => {
  const { chart, handler, scroll } = setup(true)
  expect(scroll(-100)).toBe(false)
  scroll(-100)
  expect(vi.getTimerCount()).toBe(1)
  vi.advanceTimersByTime(16)
  expect(chart.getZoom()).toBeGreaterThan(1)
  expect(chart.getZoom()).toBeLessThan(1.5)
  vi.runAllTimers()
  expect(chart.zoomTo).toHaveBeenLastCalledWith(expect.closeTo(Math.exp(0.44)), false, [250, 150])
  scroll(90)
  handler.stop()
  expect(vi.getTimerCount()).toBe(0)
  handler.destroy()
  scroll(90)
  expect(vi.getTimerCount()).toBe(0)
})
it('关闭动效后直接缩放且不突破上下限', () => {
  const { chart, handler, scroll } = setup(false)
  for (let i = 0; i < 10; i++) scroll(-200)
  expect(chart.getZoom()).toBe(4)
  for (let i = 0; i < 10; i++) scroll(200)
  expect(chart.getZoom()).toBe(0.3)
  expect(vi.getTimerCount()).toBe(0)
  handler.destroy()
})
