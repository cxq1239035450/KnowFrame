/**
 * @file 镜头素材协议测试
 * @description 验证声音开关、画质与模型取值、素材状态与旧渲染请求兼容性（旧字段 generateClips 被忽略），拒绝非法素材标识和时长。
 */
import { describe, expect, it } from 'vitest'
import { RenderVideoRequestSchema } from '../schemas/video-studio.schema'
import { VideoClipSchema } from '../schemas/video-clip.schema'

describe('ComfyUI 镜头协议', () => {
  it('声音开关未传时沿用任务设置，只接受布尔值；旧字段 generateClips 被忽略', () => {
    expect(RenderVideoRequestSchema.parse({})).toEqual({})
    expect(RenderVideoRequestSchema.parse({ clipAudio: true, regenerateClipIds: [] })).toEqual({
      clipAudio: true,
      regenerateClipIds: [],
    })
    expect(RenderVideoRequestSchema.parse({ generateClips: false })).toEqual({})
    expect(RenderVideoRequestSchema.safeParse({ regenerateClipIds: ['bad'] }).success).toBe(false)
    expect(RenderVideoRequestSchema.safeParse({ clipAudio: 'true' }).success).toBe(false)
  })
  it('画质与模型只接受 HappyWan 支持的取值，未传时沿用任务设置', () => {
    expect(
      RenderVideoRequestSchema.parse({ clipResolution: '1080P', clipModel: 'happywan-prime' }),
    ).toMatchObject({ clipResolution: '1080P', clipModel: 'happywan-prime' })
    expect(RenderVideoRequestSchema.parse({ clipAudio: false })).not.toHaveProperty(
      'clipResolution',
    )
    expect(RenderVideoRequestSchema.safeParse({ clipResolution: '4K' }).success).toBe(false)
    expect(RenderVideoRequestSchema.safeParse({ clipResolution: '720p' }).success).toBe(false)
    expect(RenderVideoRequestSchema.safeParse({ clipModel: 'wan2.1' }).success).toBe(false)
  })
  it('生成方式与引导方式只接受约定取值，未传时沿用任务设置', () => {
    expect(
      RenderVideoRequestSchema.parse({ clipSplitMode: 'single', clipGuideMode: 'first_frame' }),
    ).toEqual({ clipSplitMode: 'single', clipGuideMode: 'first_frame' })
    expect(RenderVideoRequestSchema.parse({})).not.toHaveProperty('clipSplitMode')
    expect(RenderVideoRequestSchema.safeParse({ clipSplitMode: 'auto' }).success).toBe(false)
    expect(RenderVideoRequestSchema.safeParse({ clipGuideMode: 'last_frame' }).success).toBe(false)
  })
  it('未知状态是合法业务结果，非法时长和状态不能通过；素材必须标明是否有声', () => {
    const clip = {
      id: '00000000-0000-4000-8000-000000000001',
      generationId: '00000000-0000-4000-8000-000000000002',
      shotIndex: 0,
      status: 'unknown',
      workflowVersion: 'happywan-t2v-v1',
      durationSec: 2,
      audio: false,
      error: null,
      mediaUrl: null,
      createdAt: '2026-12-10T00:00:00.000Z',
    }
    expect(VideoClipSchema.safeParse(clip).success).toBe(true)
    expect(VideoClipSchema.parse({ ...clip, shotEndIndex: 3 }).shotEndIndex).toBe(3)
    expect(VideoClipSchema.safeParse({ ...clip, shotEndIndex: 0 }).success).toBe(false)
    expect(VideoClipSchema.safeParse({ ...clip, shotIndex: -1, shotEndIndex: 2 }).success).toBe(
      false,
    )
    expect(VideoClipSchema.safeParse({ ...clip, audio: true }).success).toBe(true)
    expect(VideoClipSchema.safeParse({ ...clip, audio: undefined }).success).toBe(false)
    expect(
      VideoClipSchema.safeParse({ ...clip, resolution: '480P', model: 'happywan-prime' }).success,
    ).toBe(true)
    expect(VideoClipSchema.safeParse({ ...clip, resolution: '2K' }).success).toBe(false)
    expect(VideoClipSchema.safeParse({ ...clip, shotIndex: -1 }).success).toBe(true)
    expect(VideoClipSchema.safeParse({ ...clip, shotIndex: -2 }).success).toBe(false)
    expect(VideoClipSchema.safeParse({ ...clip, durationSec: 0 }).success).toBe(false)
    expect(VideoClipSchema.safeParse({ ...clip, status: 'missing' }).success).toBe(false)
  })
})
