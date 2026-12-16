/**
 * @file 工作台即时编辑草稿组装测试
 * @description 验证脚本字段、镜头画面/单字段字幕、段首连续运镜引导、手工分段拆分与素材拖拽绑定（含需实拍防呆与首帧起拍第 1 段拦截）的保存请求组装，以及锁定与非法状态拦截。
 */
import { describe, expect, it } from 'vitest'
import { VideoContinuation, VideoResourceKind, type VideoGeneration } from '@knowframe/shared'
import {
  buildCanvasDraftSave,
  canvasBindBlock,
  canvasEditBlock,
  scriptDraftOf,
} from './canvas-draft'

const generation = (patch: Partial<VideoGeneration> = {}): VideoGeneration =>
  ({
    id: 'g1',
    attempt: 2,
    draftRevision: 5,
    running: false,
    scriptReview: { running: false },
    durationSec: 10,
    title: '球阀',
    script: '展示球阀',
    videoPrompt: 'valve',
    negativePrompt: 'text',
    clipAudio: false,
    captionsEnabled: true,
    clipResolution: '720p',
    clipModel: null,
    clipSplitMode: 'smart',
    clipGuideMode: 'reference',
    shots: [
      { startSec: 0, endSec: 4, visual: '车间全景', caption: 'Factory' },
      { startSec: 4, endSec: 10, visual: '阀门近景', caption: 'Valve' },
    ],
    ...patch,
  }) as unknown as VideoGeneration

describe('scriptDraftOf', () => {
  it('空字段转为空字符串', () => {
    expect(
      scriptDraftOf({ title: null, script: null, videoPrompt: 'v', negativePrompt: null }),
    ).toEqual({
      title: '',
      script: '',
      videoPrompt: 'v',
      negativePrompt: '',
    })
  })
})

describe('buildCanvasDraftSave', () => {
  it('修改脚本标题并沿用镜头与生成设置', () => {
    const result = buildCanvasDraftSave(generation(), { script: { title: ' 新标题 ' } })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value).toMatchObject({
      attempt: 2,
      draftRevision: 5,
      title: '新标题',
      script: '展示球阀',
      videoPrompt: 'valve',
      clipResolution: '720p',
      clipSplitMode: 'smart',
      captionsEnabled: true,
    })
    expect(result.value.shots).toHaveLength(2)
    expect(result.value).not.toHaveProperty('clipModel')
    expect(result.value).not.toHaveProperty('regenerateClipIds')
  })

  it('修改镜头画面与字幕，时间轴保持不变', () => {
    const result = buildCanvasDraftSave(generation(), {
      shots: [{ index: 1, visual: ' 阀门特写 ', caption: 'Close-up' }],
    })
    expect(result.ok && result.value.shots).toEqual([
      { startSec: 0, endSec: 4, visual: '车间全景', caption: 'Factory' },
      { startSec: 4, endSec: 10, visual: '阀门特写', caption: 'Close-up' },
    ])
  })

  it('不存在的镜头与不合法的内容返回原因', () => {
    expect(
      buildCanvasDraftSave(generation(), { shots: [{ index: 5, visual: 'x', caption: '' }] }),
    ).toEqual({
      ok: false,
      error: '第 6 镜不存在',
    })
    expect(buildCanvasDraftSave(generation(), { script: { videoPrompt: ' ' } }).ok).toBe(false)
  })

  it('任务执行中、审核中、无分镜或不支持草稿时不能编辑', () => {
    expect(canvasEditBlock(generation())).toBeUndefined()
    expect(canvasEditBlock(generation({ running: true }))).toContain('执行中')
    expect(
      canvasEditBlock(generation({ scriptReview: { running: true } } as Partial<VideoGeneration>)),
    ).toContain('审核')
    expect(canvasEditBlock(generation({ shots: [] }))).toContain('分镜')
    expect(canvasEditBlock(generation({ draftRevision: undefined }))).toContain('不支持')
    expect(buildCanvasDraftSave(generation({ running: true }), {}).ok).toBe(false)
  })

  it('仅修改单镜字幕时保留原画面描述', () => {
    const result = buildCanvasDraftSave(generation(), {
      shots: [{ index: 0, caption: ' 新首镜字幕 ' }],
    })
    expect(result.ok && result.value.shots?.[0]).toMatchObject({
      visual: '车间全景',
      caption: '新首镜字幕',
    })
  })

  it('更新段首连续运镜引导与手工拆分段落，并拦截首镜末帧衔接', () => {
    expect(
      buildCanvasDraftSave(generation(), {
        shotGuides: [{ index: 0, entryGuide: VideoContinuation.TAIL }],
      }),
    ).toEqual({ ok: false, error: '第 1 镜没有上一段末帧可衔接' })

    const updated = buildCanvasDraftSave(generation(), {
      shotGuides: [{ index: 1, entryGuide: VideoContinuation.TAIL }],
      shotGroups: [{ index: 1, startNewGroup: true }],
    })
    expect(updated.ok && updated.value.shots?.[1]).toMatchObject({
      entryGuide: VideoContinuation.TAIL,
      startNewGroup: true,
    })

    const cleared = buildCanvasDraftSave(
      generation({
        shots: [
          { startSec: 0, endSec: 4, visual: '车间全景', caption: 'Factory' },
          {
            startSec: 4,
            endSec: 10,
            visual: '阀门近景',
            caption: 'Valve',
            entryGuide: VideoContinuation.CONTEXT,
            startNewGroup: true,
          },
        ],
      }),
      {
        shotGuides: [{ index: 1, entryGuide: null }],
        shotGroups: [{ index: 1, startNewGroup: false }],
      },
    )
    expect(cleared.ok).toBe(true)
    if (!cleared.ok) return
    expect(cleared.value.shots?.[1]?.entryGuide).toBeUndefined()
    expect(cleared.value.shots?.[1]?.startNewGroup).toBeUndefined()
  })

  it('拖拽绑定参考图自动写入画面名称并拒绝在需实拍镜头绑定 AI 图', () => {
    const bound = buildCanvasDraftSave(generation(), {
      bindResource: {
        shotIndex: 1,
        resource: {
          kind: VideoResourceKind.PROP,
          name: '高温球阀主体',
          imageId: '11111111-1111-4111-8111-111111111111',
        },
        isAiGenerated: false,
      },
    })
    expect(bound.ok).toBe(true)
    if (!bound.ok) return
    expect(bound.value.shots?.[1]?.visual).toContain('高温球阀主体')
    expect(bound.value.shots?.[1]?.resources).toEqual([
      {
        kind: VideoResourceKind.PROP,
        name: '高温球阀主体',
        imageId: '11111111-1111-4111-8111-111111111111',
      },
    ])

    const liveBlocked = buildCanvasDraftSave(
      generation({
        shots: [
          { startSec: 0, endSec: 4, visual: '【需实拍素材】车间全景', caption: 'Factory' },
          { startSec: 4, endSec: 10, visual: '阀门近景', caption: 'Valve' },
        ],
      }),
      {
        bindResource: {
          shotIndex: 0,
          resource: {
            kind: VideoResourceKind.SCENE,
            name: 'AI 化工车间',
            imageId: '22222222-2222-4222-8222-222222222222',
          },
          isAiGenerated: true,
        },
      },
    )
    expect(liveBlocked.ok).toBe(false)
    if (!liveBlocked.ok) expect(liveBlocked.error).toContain('需实拍')
  })

  it('首帧起拍时拒绝给第 1 段分镜绑定参考图，后续分段不受影响', () => {
    const firstFrame = generation({ clipGuideMode: 'first_frame', clipSplitMode: 'per_shot' })
    const resource = {
      kind: VideoResourceKind.PROP,
      name: '阀门',
      imageId: '11111111-1111-4111-8111-111111111111',
    }
    expect(canvasBindBlock(firstFrame, 0)).toContain('首帧起拍模式下第 1 段只使用首帧图')
    expect(canvasBindBlock(firstFrame, 1)).toBeUndefined()
    expect(canvasBindBlock(generation({ clipSplitMode: 'per_shot' }), 0)).toBeUndefined()
    const blocked = buildCanvasDraftSave(firstFrame, { bindResource: { shotIndex: 0, resource } })
    expect(blocked.ok).toBe(false)
    expect(buildCanvasDraftSave(firstFrame, { bindResource: { shotIndex: 1, resource } }).ok).toBe(
      true,
    )
    const single = generation({ clipGuideMode: 'first_frame', clipSplitMode: 'single' })
    expect(canvasBindBlock(single, 1)).toBeDefined()
  })
})
