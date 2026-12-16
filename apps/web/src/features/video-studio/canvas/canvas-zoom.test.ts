/**
 * @file 画布空间视口与缩放计算测试
 * @description 验证「适应窗口」比例、指针中心锚定缩放、漫游位移边界收敛与小地图视口指示框计算。
 */
import { describe, expect, it } from 'vitest'
import {
  CANVAS_MIN_WIDTH,
  focusOffset,
  clampPan,
  fitZoom,
  minimapViewportRect,
  zoomAroundPoint,
} from './canvas-zoom'

describe('fitZoom', () => {
  it('可见宽度放得下四列时保持 100%', () => {
    expect(fitZoom(1572)).toBe(1)
    expect(fitZoom(1920)).toBe(1)
  })

  it('窄屏缩小到四列恰好放下，不出现横向滚动', () => {
    const zoom = fitZoom(1200)
    expect(zoom).toBeLessThan(1)
    expect(CANVAS_MIN_WIDTH * zoom).toBeLessThanOrEqual(1200)
  })

  it('极窄时不低于最小缩放', () => {
    expect(fitZoom(300)).toBe(0.5)
  })
})

describe('zoomAroundPoint & clampPan & minimapViewportRect', () => {
  it('以鼠标位置为中心放大时保持指针下方的世界坐标不变', () => {
    const anchor = { x: 400, y: 300 }
    const beforePan = { x: -40, y: -20 }
    const beforeWorldX = (anchor.x - beforePan.x) / 0.8
    const result = zoomAroundPoint(0.8, 1.0, beforePan, anchor)
    const afterWorldX = (anchor.x - result.pan.x) / result.scale
    expect(result.scale).toBe(1)
    expect(Math.abs(afterWorldX - beforeWorldX)).toBeLessThanOrEqual(1)
  })

  it('漫游边界允许将底部内容移至视口内且不拖丢画布，右侧浮层展开时可继续向左平移避让', () => {
    const clamped = clampPan(
      { x: -9999, y: -9999 },
      { width: 1200, height: 600 },
      { width: 1680, height: 1000 },
      1,
    )
    expect(clamped.y).toBe(600 - 1000)
    expect(clamped.x).toBe(1200 - 1680)

    const withOverlay = clampPan(
      { x: -9999, y: 0 },
      { width: 1200, height: 600 },
      { width: 1200, height: 600 },
      1,
      424,
    )
    expect(withOverlay.x).toBe(-424)
  })

  it('小地图视口矩形归一化在 0..1 区间内', () => {
    const rect = minimapViewportRect(
      { x: -200, y: -150 },
      { width: 800, height: 500 },
      { width: 1600, height: 1000 },
      1,
    )
    expect(rect.left).toBeCloseTo(0.125)
    expect(rect.top).toBeCloseTo(0.15)
    expect(rect.width).toBeCloseTo(0.5)
    expect(rect.height).toBeCloseTo(0.5)
  })
})

it('只把越过视口边缘的键盘焦点移回可见区域', () => {
  expect(focusOffset(30, 50, 120)).toBe(0)
  expect(focusOffset(-20, 10, 120)).toBe(28)
  expect(focusOffset(90, 140, 120)).toBe(-28)
})
