/**
 * @file 分段引导与字幕定位契约测试
 * @description 约束分组断点、指定关键帧格式及合法字幕位置，验证不带新字段的旧请求。
 */
import { expect, it } from 'vitest'
import { RenderVideoRequestSchema, VideoEditSchema, videoClipSegments } from '..'
const id = '22222222-2222-4222-8222-222222222222'
const shots = [
  { startSec: 0, endSec: 3, visual: '全景', caption: '' },
  { startSec: 3, endSec: 6, visual: '拉近', caption: '' },
]
it('承接标记保留分界，拒绝非法素材键', () => {
  expect(videoClipSegments(shots, 'smart')).toHaveLength(1)
  for (const entryGuide of ['tail', 'context', id]) {
    const input = RenderVideoRequestSchema.parse({ shots: [shots[0], { ...shots[1], entryGuide }] })
    expect(videoClipSegments(input.shots!, 'smart')).toHaveLength(2)
  }
  expect(
    RenderVideoRequestSchema.safeParse({ shots: [{ ...shots[0], entryGuide: '/tmp/x' }] }).success,
  ).toBe(false)
})
it('字幕位置向后兼容', () => {
  const old = { clipIds: [id], captionsEnabled: true, keepAudio: true, captions: [] }
  expect(VideoEditSchema.parse(old)).toEqual(old)
  expect(VideoEditSchema.safeParse({ ...old, captionPosition: 'left' }).success).toBe(true)
  expect(VideoEditSchema.safeParse({ ...old, captionPosition: 'invalid' }).success).toBe(false)
})
