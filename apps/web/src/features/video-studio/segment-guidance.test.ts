/**
 * @file 章节衔接建议测试
 * @description 验证分组、章节、手工引导和重复应用不会改写时间线。
 */
import { expect, it } from 'vitest'
import { VideoContinuation, videoClipSegments, VideoClipSplitMode } from '@knowframe/shared'
import { suggestGuides, isLinked } from './segment-guidance'
import type { ShotDraft } from './shots'

it('两分钟素材产生六条独立链，不覆盖手工切点和关键帧', () => {
  const shots: ShotDraft[] = Array.from({ length: 24 }, (_, i) => ({
    endSec: (i + 1) * 5,
    caption: '',
    visual: '产品',
  }))
  const segments = videoClipSegments(
    shots.map((s, i) => ({ ...s, startSec: i * 5 })),
    VideoClipSplitMode.SMART,
  )
  expect(segments).toHaveLength(12)
  const guided = suggestGuides(shots, segments)
  expect(guided.filter(s => isLinked(s.entryGuide))).toHaveLength(6)
  expect(suggestGuides(guided, segments)).toEqual(guided)
  expect(shots.some(s => s.entryGuide)).toBe(false)
  shots[2]!.startNewGroup = true
  shots[4]!.entryGuide = 'c94785aa-5829-4758-b7db-12bcab9930b9'
  shots[6]!.entryGuide = VideoContinuation.TAIL
  const manual = suggestGuides(shots, segments)
  expect(manual.slice(0, 7)).toEqual(shots.slice(0, 7))
})
