/**
 * @file 长片生产契约测试
 * @description 创建、送审、确认与剪辑使用同一条两分钟时间轴，覆盖资源保护、动态章节和单段约束。
 */
import { it, expect } from 'vitest'
import {
  CreateVideoGenerationRequestSchema,
  ProductionReviewRequestSchema,
  RenderVideoRequestSchema,
  VideoEditSchema,
} from '../schemas/video-studio.schema'
import { videoChapterRanges, videoClipSegments } from '../video-clip-segments'
import { VideoClipSplitMode } from '../enums/video-clip.enum'
import { VideoClipPlanSchema } from '../schemas/video-clip.schema'
it('120 秒、24 镜、12 段可送审确认并保存长字幕轨', () => {
  const shots = Array.from({ length: 24 }, (_, i) => ({
    startSec: i * 5,
    endSec: i * 5 + 5,
    visual: 'v',
    caption: 'c',
  }))
  const segments = videoClipSegments(shots, VideoClipSplitMode.SMART)
  expect(segments).toHaveLength(12)
  expect(videoChapterRanges(120)).toHaveLength(6)
  expect(videoChapterRanges(46).at(-1)?.endSec).toBe(46)
  expect(CreateVideoGenerationRequestSchema.parse({ durationSec: '120' }).durationSec).toBe(120)
  expect(ProductionReviewRequestSchema.safeParse({ attempt: 1, shots }).success).toBe(true)
  expect(
    RenderVideoRequestSchema.safeParse({
      shots,
      approvedNewShotIndices: segments.map(s => s.shotIndex),
    }).success,
  ).toBe(true)
  expect(
    VideoEditSchema.safeParse({
      clipIds: segments.map((_, i) => '00000000-0000-4000-8000-' + String(i).padStart(12, '0')),
      captionsEnabled: true,
      keepAudio: false,
      captions: Array.from({ length: 120 }, (_, i) => ({
        startSec: i,
        endSec: i + 1,
        caption: 'c',
      })),
    }).success,
  ).toBe(true)
})
it('跨边界保护及企业预算', () => {
  expect(videoChapterRanges(1801)).toEqual([])
  const plan = { items: [{ shotIndex: 0, durationSec: 10, action: 'create', clipId: null }] }
  expect(VideoClipPlanSchema.safeParse({ ...plan, maxNewSeconds: 0 }).success).toBe(true)
  expect(VideoClipPlanSchema.safeParse({ ...plan, maxNewSeconds: -1 }).success).toBe(false)
})
