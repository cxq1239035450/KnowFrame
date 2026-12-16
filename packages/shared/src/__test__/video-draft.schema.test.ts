/**
 * @file 视频草稿 schema 与改动摘要测试
 * @description 校验手动保存与恢复请求的版本号边界、生成任务的草稿版本号兼容旧服务端，以及改动摘要对镜头、文字与生成设置的描述。
 */
import { describe, expect, it } from 'vitest'
import {
  RestoreVideoDraftRequestSchema,
  SaveVideoDraftRequestSchema,
  VideoDraftRevisionParamSchema,
  type VideoDraftSnapshot,
} from '../schemas/video-draft.schema'
import { RenderVideoRequestSchema, ProductionReviewRequestSchema } from '../schemas/video-studio.schema'
import { summarizeVideoDraftChange } from '../video-draft-summary'

const snapshot = (patch: Partial<VideoDraftSnapshot> = {}): VideoDraftSnapshot => ({
  title: '螺栓',
  script: '展示螺栓',
  shots: [
    { startSec: 0, endSec: 3, visual: '车间', caption: 'Factory' },
    { startSec: 3, endSec: 6, visual: '螺栓', caption: 'Bolts' },
  ],
  videoPrompt: 'factory',
  negativePrompt: 'on-screen text',
  clipAudio: false,
  captionsEnabled: true,
  clipResolution: null,
  clipModel: null,
  clipSplitMode: 'per_shot',
  clipGuideMode: 'reference',
  ...patch,
})

describe('SaveVideoDraftRequestSchema', () => {
  it('要求轮次与草稿版本号，拒绝付费重做指令与未知字段', () => {
    const body = { attempt: 1, draftRevision: 3, script: ' 展示螺栓 ' }
    expect(SaveVideoDraftRequestSchema.parse(body).script).toBe('展示螺栓')
    for (const invalid of [
      { attempt: 1, script: 'x' },
      { ...body, draftRevision: -1 },
      { ...body, regenerateClipIds: [] },
      { ...body, parallelism: 2 },
      { ...body, unknown: true },
    ]) {
      expect(SaveVideoDraftRequestSchema.safeParse(invalid).success).toBe(false)
    }
  })

  it('审核与生成请求的草稿版本号可省略，兼容旧客户端', () => {
    expect(ProductionReviewRequestSchema.safeParse({ attempt: 1 }).success).toBe(true)
    expect(ProductionReviewRequestSchema.parse({ attempt: 1, draftRevision: 2 }).draftRevision).toBe(2)
    expect(RenderVideoRequestSchema.safeParse({ draftRevision: -1 }).success).toBe(false)
  })
})

describe('RestoreVideoDraftRequestSchema 与版本参数', () => {
  it('恢复请求只接受非负整数版本号', () => {
    expect(RestoreVideoDraftRequestSchema.safeParse({ attempt: 0, draftRevision: 0 }).success).toBe(true)
    expect(RestoreVideoDraftRequestSchema.safeParse({ attempt: 0 }).success).toBe(false)
    expect(
      RestoreVideoDraftRequestSchema.safeParse({ attempt: 0, draftRevision: 1, extra: 1 }).success,
    ).toBe(false)
  })

  it('路径中的版本号按数字解析', () => {
    const id = '7f1c1d4e-5c8b-4b7a-9a7e-2f5a1c3d4e5f'
    expect(VideoDraftRevisionParamSchema.parse({ id, revision: '4' }).revision).toBe(4)
    expect(VideoDraftRevisionParamSchema.safeParse({ id, revision: '-1' }).success).toBe(false)
    expect(VideoDraftRevisionParamSchema.safeParse({ id, revision: '1.5' }).success).toBe(false)
  })
})

describe('summarizeVideoDraftChange', () => {
  it('第一个版本描述为初稿', () => {
    expect(summarizeVideoDraftChange(null, snapshot())).toBe('初稿 2 个镜头')
    expect(summarizeVideoDraftChange(null, snapshot({ shots: [] }))).toBe('初稿')
  })

  it('按镜头编号列出画面、字幕、时间、配图与分段的改动', () => {
    const before = snapshot()
    const after = snapshot({
      shots: [
        { startSec: 0, endSec: 2, visual: '车间', caption: 'Factory', startNewGroup: true },
        {
          startSec: 2,
          endSec: 6,
          visual: '螺纹特写',
          caption: 'A2-70',
          resources: [
            { kind: 'scene', name: '螺纹', imageId: '7f1c1d4e-5c8b-4b7a-9a7e-2f5a1c3d4e5f' },
          ],
        },
      ],
    })
    expect(summarizeVideoDraftChange(before, after)).toBe(
      '镜头 2 画面；镜头 2 字幕；镜头 1、2 时间；镜头 2 配图；镜头 1 分段与承接',
    )
  })

  it('镜头数变化、文字与生成设置的改动分别描述', () => {
    const after = snapshot({
      title: '新标题',
      negativePrompt: null,
      clipAudio: true,
      shots: snapshot().shots.slice(0, 1),
    })
    expect(summarizeVideoDraftChange(snapshot(), after)).toBe(
      '镜头数 2 → 1；标题；负面提示词；镜头生成设置',
    )
  })

  it('没有变化时说明内容未变化，过长摘要被截断', () => {
    expect(summarizeVideoDraftChange(snapshot(), snapshot())).toBe('内容未变化')
    const many = Array.from({ length: 60 }, (_, i) => ({
      startSec: i,
      endSec: i + 1,
      visual: 'a',
      caption: 'a',
    }))
    const changed = many.map(shot => ({ ...shot, visual: 'b', caption: 'b' }))
    const summary = summarizeVideoDraftChange(snapshot({ shots: many }), snapshot({ shots: changed }))
    expect(summary.length).toBe(200)
    expect(summary.endsWith('…')).toBe(true)
  })
})
