/**
 * @file 智能分段和镜头范围契约测试
 * @description 验证短镜头组合、场景和手动边界、文字预算、时间轴覆盖、旧模式及计划和素材的兼容性。
 */
import { describe, expect, it } from 'vitest'
import {
  VideoClipSplitMode,
  VideoResourceKind,
  VideoClipPlanSchema,
  RenderVideoRequestSchema,
  VideoClipPlanAction,
  videoClipSegments,
  videoSegmentLabel,
  type VideoShot,
  type VideoShotResource,
} from '../index'

const { SMART, SINGLE, PER_SHOT } = VideoClipSplitMode
function shots(...seconds: number[]): VideoShot[] {
  let time = 0
  return seconds.map(length => {
    const startSec = time
    time += length
    return { startSec, endSec: time, visual: '向前跟拍', caption: '原字幕' }
  })
}
const shop: VideoShotResource = {
  kind: VideoResourceKind.SCENE,
  name: '车间',
  imageId: '12345678-1234-4000-8000-000000000001',
}
const desk: VideoShotResource = {
  ...shop,
  name: '办公室',
  imageId: '12345678-1234-4000-8000-000000000002',
}
const worker: VideoShotResource = { ...shop, kind: VideoResourceKind.PERSON, name: '工人' }
const names = (list: VideoShot[]) => videoClipSegments(list, SMART).map(videoSegmentLabel)

describe('智能生成片段', () => {
  it('12 秒内的连续短镜共享一次生成，保留原分镜时间和字幕', () => {
    const list = shots(1, 2, 4, 5)
    expect(videoClipSegments(list, SMART)).toEqual([
      { shotIndex: 0, shotEndIndex: 3, startSec: 0, endSec: 12 },
    ])
    expect(list).toEqual(shots(1, 2, 4, 5))
  })
  it('把 16 秒的短镜均衡切成两组，避免 15 秒后剩 1 秒', () => {
    expect(videoClipSegments(shots(3, 5, 4, 3, 1), SMART)).toEqual([
      { shotIndex: 0, shotEndIndex: 1, startSec: 0, endSec: 8 },
      { shotIndex: 2, shotEndIndex: 4, startSec: 8, endSec: 16 },
    ])
    expect(names(shots(5, 5, 5))).toEqual(['镜头 1–3'])
    expect(names(shots(16, 4, 3))).toEqual(['镜头 1', '镜头 2–3'])
    expect(names(shots(45))).toEqual(['镜头 1'])
    expect(names([])).toEqual([])
  })
  it('遇到不同场景参考图时分开，未引用的场景不影响组合', () => {
    const list = shots(2, 3, 2, 2).map((row, i) => ({
      ...row,
      visual: ['车间', '车间', '办公室', '办公室'][i] ?? '',
      resources: [shop, desk],
    }))
    expect(names(list)).toEqual(['镜头 1–2', '镜头 3–4'])
    expect(names(list.map(row => ({ ...row, visual: '车间' })))).toEqual(['镜头 1–4'])
  })
  it('时长相当时优先让连续出现的同一人物共享画面', () => {
    const list = shots(4, 4, 4, 4, 4).map((s, i) =>
      i === 1 || i === 2 ? { ...s, visual: '工人', resources: [worker] } : s,
    )
    expect(names(list)).toEqual(['镜头 1–3', '镜头 4–5'])
  })
  it('按用户要求另起一段，切换模式不改变手工边界', () => {
    const list = shots(3, 4, 3).map((s, i) => (i === 1 ? { ...s, startNewGroup: true } : s))
    expect(names(list)).toEqual(['镜头 1', '镜头 2–3'])
    expect(videoClipSegments(list, PER_SHOT).map(videoSegmentLabel)).toEqual([
      '镜头 1',
      '镜头 2',
      '镜头 3',
    ])
    expect(videoClipSegments(list, SINGLE)).toEqual([{ shotIndex: -1, startSec: 0, endSec: 10 }])
    expect(videoSegmentLabel({ shotIndex: -1 })).toBe('整段')
    expect(RenderVideoRequestSchema.parse({ clipSplitMode: SMART, shots: list }).shots).toEqual(
      list,
    )
    expect(
      RenderVideoRequestSchema.safeParse({ shots: [{ ...list[0], startNewGroup: 'yes' }] }).success,
    ).toBe(false)
    const omitSheetList = shots(3, 4, 3).map((s, i) => (i === 1 ? { ...s, omitProductSheet: true } : s))
    expect(names(omitSheetList)).toEqual(['镜头 1', '镜头 2', '镜头 3'])
  })
  it('大段正文超过单组预算时分开，绝不截断原文', () => {
    const list = shots(3, 4).map(s => ({ ...s, visual: '镜'.repeat(4001) }))
    expect(names(list)).toEqual(['镜头 1', '镜头 2'])
    expect(list[0]?.visual).toHaveLength(4001)
  })
  it('遍历不同节奏和手动切点，首尾相接且每个原分镜恰好使用一次', () => {
    for (let i = 0; i < 128; i++) {
      const list = shots(1, 4.2, 3.8, 4, 5, 1, 3, 4).map((s, k) => ({
        ...s,
        startNewGroup: k > 0 && !!(i & (1 << (k - 1))),
      }))
      const parts = videoClipSegments(list, SMART)
      let start = 0
      for (const part of parts) {
        const end = part.shotEndIndex ?? part.shotIndex
        expect(part.shotIndex).toBe(start)
        expect(part.startSec).toBe(list[start]?.startSec)
        expect(part.endSec).toBe(list[end]?.endSec)
        expect(part.endSec - part.startSec).toBeLessThanOrEqual(15)
        expect(list.slice(start + 1, end + 1).some(s => s.startNewGroup)).toBe(false)
        start = end + 1
      }
      expect(start).toBe(list.length)
    }
  })
  it('计划不得有逆序或相交范围，整段只允许一个条目', () => {
    const item = {
      shotIndex: 0,
      shotEndIndex: 2,
      action: VideoClipPlanAction.CREATE,
      durationSec: 8,
      clipId: null,
    }
    const valid = (...items: unknown[]) => VideoClipPlanSchema.safeParse({ items }).success
    expect(valid(item, { ...item, shotIndex: 3, shotEndIndex: 4 })).toBe(true)
    expect(valid(item, { ...item, shotIndex: 2, shotEndIndex: 5 })).toBe(false)
    expect(valid({ ...item, shotIndex: 2 })).toBe(false)
    expect(valid({ ...item, shotIndex: -1 })).toBe(false)
    expect(valid({ ...item, shotIndex: -1, shotEndIndex: undefined }, item)).toBe(false)
  })
})
