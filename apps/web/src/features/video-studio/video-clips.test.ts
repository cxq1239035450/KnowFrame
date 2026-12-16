/**
 * @file 镜头素材展示规则测试
 * @description 验证镜头版本、付费提示、声音设置与生成请求的字段边界。
 */
import { describe, expect, it } from 'vitest'
import { type VideoClip, type VideoGeneration, WHOLE_VIDEO_SHOT_INDEX } from '@knowframe/shared'
import {
  buildClipRenderFields,
  captionsLabel,
  clipAudioLabel,
  clipShotLabel,
  describeClipEngine,
  formatClipSpec,
  guideModeIssue,
  guideModeState,
  initialClipModes,
  initialClipSpec,
  isSilentAndUncaptioned,
  latestClips,
} from './video-clips'

const clip = (id: string, status: VideoClip['status'], createdAt: string): VideoClip => ({
  id,
  status,
  createdAt,
  generationId: 'g',
  shotIndex: 0,
  durationSec: 2,
  workflowVersion: 'v1',
  error: null,
  mediaUrl: null,
  audio: false,
})
describe('镜头素材展示', () => {
  it('规格优先取任务设置，其次服务端默认，最后 720P 与标准模型', () => {
    const generation = { clipResolution: null, clipModel: null } as VideoGeneration
    expect(initialClipSpec(generation, null)).toEqual({ resolution: '720P', model: 'happywan' })
    const engine = { id: 'comfyui', label: 'ComfyUI', defaultResolution: '480P' as const }
    expect(initialClipSpec(generation, engine)).toEqual({ resolution: '480P', model: 'happywan' })
    expect(
      initialClipSpec(
        { clipResolution: '1080P', clipModel: 'happywan-prime' } as VideoGeneration,
        engine,
      ),
    ).toEqual({ resolution: '1080P', model: 'happywan-prime' })
  })
  it('素材规格展示画质与模型，模拟素材显示占位', () => {
    expect(formatClipSpec({ resolution: '1080P', model: 'happywan-prime' })).toBe(
      '1080P · HappyWan Prime 增强',
    )
    expect(formatClipSpec({ resolution: null, model: null })).toBe('—')
    expect(formatClipSpec({})).toBe('—')
  })
  it('同镜头选择最新记录且不修改输入', () => {
    const old = clip('old', 'succeeded', '2026-12-09T00:00:00Z')
    const recent = clip('new', 'running', '2026-12-10T00:00:00Z')
    expect(latestClips([old, recent])).toEqual([recent])
  })
  it('整段素材的镜头序号显示为“整段”，并排在逐镜头素材之前', () => {
    expect(clipShotLabel(WHOLE_VIDEO_SHOT_INDEX)).toBe('整段')
    expect(clipShotLabel(0)).toBe('1')
    const whole = { ...clip('whole', 'succeeded', '2026-12-10T00:00:00Z'), shotIndex: -1 }
    const first = clip('first', 'succeeded', '2026-12-09T00:00:00Z')
    expect(latestClips([first, whole]).map(c => c.id)).toEqual(['whole', 'first'])
  })
})

describe('生成方式与引导方式', () => {
  const SPEC = { resolution: '720P', model: 'happywan' } as const
  const MODES = { splitMode: 'single', guideMode: 'first_frame' } as const

  it('默认取任务已选的方式', () => {
    expect(initialClipModes({ clipSplitMode: 'single', clipGuideMode: 'reference' })).toEqual({
      splitMode: 'single',
      guideMode: 'reference',
    })
  })

  it('首帧起拍缺少首帧图时明确标出问题，不退回参考图', () => {
    expect(guideModeState('first_frame', true)).toEqual({
      label: '首帧起拍',
      missingFirstFrame: false,
    })
    expect(guideModeState('first_frame', false)).toEqual({
      label: '首帧起拍（缺少首帧图）',
      missingFirstFrame: true,
    })
    expect(guideModeState('reference', false)).toEqual({
      label: '参考图保持一致',
      missingFirstFrame: false,
    })
    expect(guideModeIssue('first_frame', false)).toContain('请在素材准备中上传首帧图')
    expect(guideModeIssue('first_frame', true)).toBeUndefined()
    expect(guideModeIssue('reference', false)).toBeUndefined()
  })

  it('渲染字段始终包含规格、方式与声音设置，不再发送 generateClips', () => {
    const input = {
      regenerateClipIds: ['c1'],
      spec: SPEC,
      modes: MODES,
      audio: true,
    }
    expect(buildClipRenderFields(input)).toEqual({
      regenerateClipIds: ['c1'],
      clipResolution: '720P',
      clipModel: 'happywan',
      clipSplitMode: 'single',
      clipGuideMode: 'first_frame',
      clipAudio: true,
    })
    expect(buildClipRenderFields(input)).not.toHaveProperty('captionsEnabled')
    expect(
      buildClipRenderFields({ ...input, modes: { ...MODES, guideMode: 'reference' } })
        .clipGuideMode,
    ).toBe('reference')
    const silent = buildClipRenderFields({ ...input, audio: false })
    expect(silent.clipAudio).toBe(false)
    expect(silent).not.toHaveProperty('generateClips')
  })

  it('生成引擎说明区分声音与字幕设置', () => {
    expect(describeClipEngine(true).description).toContain('环境音和动作声音')
    expect(describeClipEngine(false).title).toContain('静音')
    expect(clipAudioLabel(true)).toBe('有声')
    expect(clipAudioLabel(false)).toBe('静音')
    expect(captionsLabel(true)).toBe('有字幕')
    expect(captionsLabel(false)).toBe('无字幕')
  })

  it('只有声音与字幕都关闭时提醒成片只剩画面', () => {
    expect(isSilentAndUncaptioned(false, false)).toBe(true)
    expect(isSilentAndUncaptioned(true, false)).toBe(false)
    expect(isSilentAndUncaptioned(false, true)).toBe(false)
    expect(isSilentAndUncaptioned(true, true)).toBe(false)
  })
})
it('同首镜不同末镜分别展示，当前分段只按完整起止范围筛选', () => {
  const old = clip('solo', 'succeeded', '2026-12-09T00:00:00Z')
  const shorter = { ...old, shotEndIndex: 1, id: 'shorter' }
  const grouped = { ...old, shotEndIndex: 2, id: 'grouped' }
  const newer = { ...grouped, id: 'newer', createdAt: '2026-12-11T00:00:00Z' }
  const clips = [newer, shorter, old, grouped]
  expect(latestClips(clips)).toEqual([old, shorter, newer])
  expect(latestClips(clips, [{ shotIndex: 0, shotEndIndex: 2, startSec: 0, endSec: 12 }])).toEqual([
    newer,
  ])
  expect(latestClips(clips, [{ shotIndex: 0, startSec: 0, endSec: 4 }])).toEqual([old])
  expect(latestClips(clips, [{ shotIndex: -1, startSec: 0, endSec: 12 }])).toEqual([])
})
