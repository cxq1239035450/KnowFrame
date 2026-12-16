/**
 * @file 画布分段视图模型测试
 * @description 验证智能分组、手工新起片段、段首引导、时间格式与分段说明。
 */
import { describe, expect, it } from 'vitest'
import { VideoClipSplitMode, VideoContinuation, type VideoShot } from '@knowframe/shared'
import {
  buildCanvasSegments,
  entryGuideLabel,
  formatClock,
  segmentRequestSeconds,
  segmentSummary,
} from './canvas-segments'

function shots(...durations: number[]): VideoShot[] {
  let start = 0
  return durations.map((d, i) => {
    const shot = { startSec: start, endSec: start + d, visual: `画面 ${i + 1}`, caption: '' }
    start += d
    return shot
  })
}

describe('buildCanvasSegments', () => {
  it('没有分镜时返回空列表', () => {
    expect(buildCanvasSegments([])).toEqual([])
  })

  it('相邻短镜头合并为约十秒一段，保留全局下标', () => {
    const result = buildCanvasSegments(shots(5, 5, 5, 5))
    expect(result.map(s => [s.label, s.startSec, s.endSec])).toEqual([
      ['P1', 0, 10],
      ['P2', 10, 20],
    ])
    expect(result[1]?.shots.map(s => s.index)).toEqual([2, 3])
    expect(result[1]?.key).toBe('seg-2')
  })

  it('按任务的拆分方式分段：逐镜一段，整段生成时只有一段且包含全部镜头', () => {
    expect(buildCanvasSegments(shots(5, 5, 5), VideoClipSplitMode.PER_SHOT)).toHaveLength(3)
    const [whole] = buildCanvasSegments(shots(5, 5, 5), VideoClipSplitMode.SINGLE)
    expect(whole?.shots.map(s => s.index)).toEqual([0, 1, 2])
    expect([whole?.startSec, whole?.endSec]).toEqual([0, 15])
  })

  it('手工新起片段和段首引导处必定断开，并带出引导方式', () => {
    const list = shots(3, 3, 3)
    list[1] = { ...list[1]!, startNewGroup: true }
    list[2] = { ...list[2]!, entryGuide: VideoContinuation.TAIL }
    const result = buildCanvasSegments(list)
    expect(result.map(s => s.shots.map(shot => shot.index))).toEqual([[0], [1], [2]])
    expect(result[2]?.entryGuide).toBe(VideoContinuation.TAIL)
    expect(result[0]?.entryGuide).toBeUndefined()
  })
})

describe('展示文案', () => {
  it('formatClock 输出两位分秒', () => {
    expect(formatClock(0)).toBe('00:00')
    expect(formatClock(10)).toBe('00:10')
    expect(formatClock(75.4)).toBe('01:15')
    expect(formatClock(-3)).toBe('00:00')
  })

  it('entryGuideLabel 区分连续、换机位、关键帧与独立画面', () => {
    expect(entryGuideLabel(VideoContinuation.TAIL)).toContain('连续运镜')
    expect(entryGuideLabel(VideoContinuation.CONTEXT)).toContain('切换机位')
    expect(entryGuideLabel('8a1f5c1e-7f0a-4b8e-9d4c-2a6b3c4d5e6f')).toContain('指定关键帧')
    expect(entryGuideLabel(undefined)).toContain('独立画面')
  })

  it('分段说明包含依赖、镜数和不少于两秒的请求时长', () => {
    const list = shots(5, 5, 1)
    list[2] = { ...list[2]!, entryGuide: VideoContinuation.TAIL }
    const [first, second] = buildCanvasSegments(list)
    expect(segmentSummary(first!)).toBe('合并 2 镜 · 请求 10s')
    expect(segmentRequestSeconds(second!)).toBe(2)
    expect(segmentSummary(second!, first)).toBe('依赖 P1 尾帧 · 单镜 · 请求 2s')
  })
})
