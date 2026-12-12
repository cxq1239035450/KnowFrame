/**
 * @file 视频剪辑请求校验测试
 * @description 校验素材版本、任务版本和独立字幕的时间约束。
 */
import { describe, it, expect } from 'vitest'
import { ComposeVideoRequestSchema } from '../schemas/video-studio.schema'
const cue = { startSec: 0.5, endSec: 2, caption: '第一条' }
const request = {
  attempt: 1,
  clipIds: ['12345678-1234-4123-8123-000000000000'],
  captionsEnabled: true,
  keepAudio: false,
  captions: [cue, { ...cue, startSec: 3, endSec: 4 }],
}
describe('视频剪辑请求', () => {
  it('允许字幕间隙或完全没有字幕', () => {
    expect(ComposeVideoRequestSchema.safeParse(request).success).toBe(true)
    expect(ComposeVideoRequestSchema.safeParse({ ...request, captions: [] }).success).toBe(true)
  })
  it.each([
    { attempt: -1 },
    { attempt: undefined },
    { clipIds: [] },
    { clipIds: ['bad'] },
    { captions: [cue, cue] },
    { captions: [{ ...cue, endSec: 0.5 }] },
    { captions: Array(101).fill(cue) },
  ])('拒绝无效请求 %#', patch => {
    expect(ComposeVideoRequestSchema.safeParse({ ...request, ...patch }).success).toBe(false)
  })
})
