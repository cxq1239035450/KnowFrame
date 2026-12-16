/**
 * @file 成片预览列展示规则测试
 * @description 覆盖预览来源的优先级、按时间取字幕、合成设置文案与合成入口的禁用原因。
 */
import {
  VideoClipSplitMode,
  VideoGenerationStatus,
  type VideoClip,
  type VideoGeneration,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  aspectRatioCss,
  captionSettingLabel,
  clipAudioLabel,
  composeBlockedReason,
  musicSettingLabel,
  previewCaption,
  previewSource,
} from './preview-column'

const GID = '6c1d2c1e-8d5f-4b8e-9b1a-1f2e3d4c5b6a'

const shots = [
  { startSec: 0, endSec: 5, caption: '第一句' },
  { startSec: 5, endSec: 10, caption: '第二句' },
] as VideoGeneration['shots']

function gen(patch: Partial<VideoGeneration> = {}): VideoGeneration {
  return {
    id: GID,
    status: 'clips_ready',
    script: '脚本',
    videoPrompt: '提示词',
    edit: null,
    renderId: null,
    videoUrl: null,
    imageUrl: null,
    shots,
    clipSplitMode: VideoClipSplitMode.PER_SHOT,
    durationSec: 10,
    captionsEnabled: true,
    clipAudio: true,
    ...patch,
  } as VideoGeneration
}

function clip(
  id: string,
  shotIndex: number,
  createdAt: string,
  mediaUrl: string | null,
): VideoClip {
  return {
    id,
    generationId: GID,
    shotIndex,
    status: 'succeeded',
    mediaUrl,
    createdAt,
  } as VideoClip
}

describe('previewSource', () => {
  const clips = [
    clip('c2', 1, '2024-01-01T00:00:00.000Z', '/c2.mp4'),
    clip('c0-old', 0, '2024-01-01T00:00:00.000Z', '/c0-old.mp4'),
    clip('c0-new', 0, '2024-01-02T00:00:00.000Z', '/c0-new.mp4'),
    clip('c0-none', 0, '2024-01-03T00:00:00.000Z', null),
  ]

  it('成片优先，其次首段最新素材，产品原图和用户首帧分开标记', () => {
    expect(
      previewSource(gen({ status: VideoGenerationStatus.RENDERED, videoUrl: '/r.mp4' }), clips),
    ).toMatchObject({
      kind: 'render',
      url: '/r.mp4',
    })
    expect(previewSource(gen(), clips).url).toBe('/c0-new.mp4')
    expect(previewSource(gen({ imageUrl: '/i.png' }), [])).toMatchObject({
      kind: 'poster',
      label: '产品示意',
    })
    expect(
      previewSource(gen({ imageUrl: '/i.png' }), [], { firstFrame: '/frame.png' }),
    ).toMatchObject({
      kind: 'poster',
      label: '首帧图',
      url: '/frame.png',
    })
    expect(previewSource(gen(), [])).toMatchObject({ kind: 'empty', url: null })
  })

  it('重新生成镜头后仍有旧成片地址时，优先播放本次镜头', () => {
    const task = gen({ videoUrl: '/old.mp4' })
    expect(previewSource(task, clips)).toMatchObject({ kind: 'clip', url: '/c0-new.mp4' })
    expect(previewSource(task, [])).toMatchObject({ kind: 'render', label: '上次成片' })
  })

  it('分段定位和播放按画布采用的镜头，不串用其他任务或旧成片', () => {
    const edit = { clipIds: ['c0-new', 'c2'], captionsEnabled: true, keepAudio: true, captions: [] }
    const task = gen({ edit, status: VideoGenerationStatus.RENDERED, videoUrl: '/old.mp4' })
    const selectedClipIds = ['c0-old', 'c2']
    expect(previewSource(task, clips, { selectedClipIds, currentSec: 2 })).toMatchObject({
      kind: 'clip',
      url: '/c0-old.mp4',
      startSec: 0,
      endSec: 5,
      nextSec: 5,
    })
    expect(previewSource(task, clips, { selectedClipIds, currentSec: 6 })).toMatchObject({
      kind: 'clip',
      url: '/c2.mp4',
      startSec: 5,
      endSec: 10,
    })
    expect(
      previewSource(
        gen(),
        clips.filter(c => c.shotIndex === 0),
        { currentSec: 6 },
      ).kind,
    ).toBe('empty')
    expect(
      previewSource(
        gen(),
        clips.map(c => ({ ...c, generationId: 'other' })),
      ).kind,
    ).toBe('empty')
  })

  it('剪辑稿已选的首段版本优先', () => {
    const edit = { clipIds: ['c0-old'], captionsEnabled: true, keepAudio: true, captions: [] }
    expect(previewSource(gen({ edit }), clips).url).toBe('/c0-old.mp4')
  })
})

describe('previewCaption', () => {
  it('按时间取字幕，未指定时间取第一条', () => {
    expect(previewCaption(gen())).toBe('第一句')
    expect(previewCaption(gen(), 6)).toBe('第二句')
    expect(previewCaption(gen(), 12)).toBeNull()
  })

  it('剪辑稿字幕优先，关闭字幕时不显示', () => {
    const edit = {
      clipIds: [GID],
      captionsEnabled: true,
      keepAudio: true,
      captions: [{ startSec: 0, endSec: 10, caption: '剪辑字幕' }],
    }
    expect(previewCaption(gen({ edit }), 6)).toBe('剪辑字幕')
    expect(previewCaption(gen({ captionsEnabled: false }))).toBeNull()
  })
})

describe('设置文案', () => {
  it('原声、字幕位置与配乐', () => {
    expect(clipAudioLabel(gen())).toBe('开启保留')
    expect(clipAudioLabel(gen({ clipAudio: false }))).toBe('未生成原声，成片静音')
    expect(captionSettingLabel(gen())).toBe('默认安全区')
    expect(captionSettingLabel(gen({ captionsEnabled: false }))).toBe('不烧录字幕')
    expect(musicSettingLabel(undefined)).toBe('不加配乐')
    expect(musicSettingLabel({ music: true, musicAssetId: GID })).toBe('从音乐库选择')
    expect(aspectRatioCss('9:16')).toBe('9 / 16')
  })
})

describe('composeBlockedReason', () => {
  it('镜头未生成时给出原因', () => {
    expect(composeBlockedReason(gen())).toBeNull()
    expect(composeBlockedReason(gen({ status: 'scripted' }))).toBe('需要先生成镜头')
  })
})
