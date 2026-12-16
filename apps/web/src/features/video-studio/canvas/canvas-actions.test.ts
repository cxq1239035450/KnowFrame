/**
 * @file 画布原地高频动作前置计算测试
 * @description 验证原地送审与直接打开轻量生成计划弹窗的前置条件（三视图确认、双审新鲜度、生产安全护栏）以及第 4 列一键默认合成的请求构造。
 */
import { describe, expect, it } from 'vitest'
import {
  BotReviewStatus,
  ScorecardVerdict,
  VideoClipGuideMode,
  VideoClipModel,
  VideoClipResolution,
  VideoClipSplitMode,
  VideoClipStatus,
  type ProductViewSet,
  type VideoClip,
  type VideoGeneration,
  type VideoReferenceImageSet,
} from '@knowframe/shared'
import { buildCanvasProductionState, buildQuickComposeBody } from './canvas-actions'

const makeGen = (patch: Partial<VideoGeneration> = {}): VideoGeneration =>
  ({
    id: '9b6a3d2e-bd47-4848-bd36-d99c50d80c1b',
    attempt: 1,
    draftRevision: 3,
    running: false,
    productViewsConfirmed: true,
    productionReviewCurrent: true,
    durationSec: 10,
    title: '高温反应釜切断阀',
    script: '严苛工况零泄漏切断。',
    videoPrompt: 'Industrial chemical valve',
    negativePrompt: '',
    publishCopy: null,
    clipAudio: false,
    captionsEnabled: true,
    clipResolution: VideoClipResolution.P720,
    clipModel: VideoClipModel.HAPPYWAN,
    clipSplitMode: VideoClipSplitMode.SMART,
    clipGuideMode: VideoClipGuideMode.REFERENCE,
    shots: [
      { startSec: 0, endSec: 5, visual: '车间全景', caption: 'Harsh Reactor' },
      { startSec: 5, endSec: 10, visual: '阀门特写', caption: 'Tight Shutoff' },
    ],
    scriptReview: {
      status: BotReviewStatus.COMPLETED,
      running: false,
      scorecard: {
        score: 88,
        verdict: ScorecardVerdict.PASS,
        reviewedAt: '2026-12-16T06:00:00.000Z',
        reviewer: { label: '双审 Bot' },
      },
    },
    ...patch,
  }) as unknown as VideoGeneration

const confirmedViews = {
  confirmed: true,
  skipped: false,
  running: false,
  current: { id: 'v1', imageUrl: '/media/v1.png' },
  history: [],
} as unknown as ProductViewSet

const emptyRefs = {
  firstFrame: null,
  references: [],
} as unknown as VideoReferenceImageSet

const engine = {
  defaultResolution: VideoClipResolution.P720,
  defaultModel: VideoClipModel.HAPPYWAN,
} as never

describe('buildCanvasProductionState', () => {
  it('素材已确认且双审有效时可直接打开生成计划弹窗', () => {
    const state = buildCanvasProductionState({
      generation: makeGen(),
      clipEngine: engine,
      views: confirmedViews,
      viewsError: false,
      refs: emptyRefs,
      refsError: false,
      assetChanges: 0,
    })
    expect(state.block).toBeUndefined()
    expect(state.current).toBe(true)
    expect(state.planBlockReason).toBeUndefined()
    expect(state.body).toMatchObject({
      attempt: 1,
      draftRevision: 3,
      title: '高温反应釜切断阀',
    })
  })

  it('审核过期不阻塞只读的生成计划，未确认三视图时给出明确的原地动作指引', () => {
    const stale = buildCanvasProductionState({
      generation: makeGen({ productionReviewCurrent: false }),
      clipEngine: engine,
      views: confirmedViews,
      viewsError: false,
      refs: emptyRefs,
      refsError: false,
      assetChanges: 0,
    })
    expect(stale.current).toBe(false)
    expect(stale.planBlockReason).toBeUndefined()

    const unconfirmed = buildCanvasProductionState({
      generation: makeGen({ productViewsConfirmed: false }),
      clipEngine: engine,
      views: { ...confirmedViews, confirmed: false },
      viewsError: false,
      refs: emptyRefs,
      refsError: false,
      assetChanges: 0,
    })
    expect(unconfirmed.block).toBeTruthy()
    expect(unconfirmed.planBlockReason).toBe(unconfirmed.block)
  })
})

describe('buildQuickComposeBody', () => {
  it('合成采用画布所选版本，保留独立字幕轨与声音设置，不改写原始剪辑稿', () => {
    const first = 'f61f54e7-5039-4b9e-a94f-5aec8f196d9a'
    const second = '9c858282-c7ad-4fc0-95a0-c60199dd19c4'
    const gen = makeGen({
      edit: {
        clipIds: [first],
        captions: [{ startSec: 1, endSec: 6, caption: '已保存字幕' }],
        captionsEnabled: true,
        keepAudio: false,
        finish: { music: true },
      },
    })
    const clips = [first, second].map((id, index) => ({
      id,
      generationId: gen.id,
      shotIndex: 0,
      shotEndIndex: 1,
      status: VideoClipStatus.SUCCEEDED,
      mediaUrl: '/clip.mp4',
      audio: true,
      createdAt: `2026-12-16T06:10:0${index}.000Z`,
    })) as VideoClip[]
    expect(buildQuickComposeBody(gen, clips)).toMatchObject({ value: { clipIds: [first] } })
    expect(buildQuickComposeBody(gen, clips, [second])).toMatchObject({
      ok: true,
      value: { ...gen.edit, clipIds: [second], attempt: gen.attempt },
    })
    expect(gen.edit?.clipIds).toEqual([first])
    expect(buildQuickComposeBody(gen, clips, ['missing'])).toMatchObject({ ok: false })
    expect(buildQuickComposeBody({ ...gen, running: true }, clips)).toMatchObject({ ok: false })
  })

  it('所有分段均有成功素材时组装一键默认合成请求，缺素材时返回明确原因', () => {
    const gen = makeGen()
    expect(buildQuickComposeBody(gen, []).ok).toBe(false)
    const clip = {
      id: 'c1996a3d-bd47-4848-bd36-d99c50d80c1b',
      generationId: gen.id,
      shotIndex: 0,
      shotEndIndex: 1,
      status: VideoClipStatus.SUCCEEDED,
      mediaUrl: '/media/c1.mp4',
      audio: false,
      createdAt: '2026-12-16T06:10:00.000Z',
    } as unknown as VideoClip
    const ok = buildQuickComposeBody(gen, [clip])
    expect(ok.ok).toBe(true)
    if (ok.ok) {
      expect(ok.value.clipIds).toEqual([clip.id])
      expect(ok.value.captions).toHaveLength(2)
    }
  })
})
