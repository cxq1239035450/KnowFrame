/**
 * @file 生成前审核交互测试
 * @description 只有当前已审版本可以确认生成，改画质和选择重做不影响脚本审核。
 */
import { expect, it } from 'vitest'
import type { VideoGeneration } from '@knowframe/shared'
import {
  changesEditTimeline,
  matchesReviewedDraft,
  matchesSavedDraft,
  reviewStaleReasons,
} from './production-review'

const draft = {
  title: '拆解',
  script: '开场展示产品',
  videoPrompt: '金属特写',
  negativePrompt: '',
  shots: [{ startSec: 0, endSec: 4, visual: '缓慢推进', caption: '细部' }],
  clipSplitMode: 'single' as const,
  clipGuideMode: 'reference' as const,
  clipAudio: false,
}
const reviewed = { ...draft, productionReviewCurrent: true }

it('已保存的定向优化可以继续处理其他建议，手动改稿需要先保存，生成视频需要复审', () => {
  const updated = { ...draft, productionReviewCurrent: false }
  expect(matchesSavedDraft(updated, draft)).toBe(true)
  expect(matchesSavedDraft(updated, { ...draft, videoPrompt: '平移' })).toBe(false)
  expect(matchesSavedDraft(updated, { ...draft, script: '新剧本' })).toBe(false)
  expect(matchesReviewedDraft(updated, draft)).toBe(false)
})

it('已审核的草稿允许调整画质，旧任务或已换图的任务不能直接生成', () => {
  expect(matchesReviewedDraft(reviewed, { ...draft, clipResolution: '480P' })).toBe(true)
  expect(matchesReviewedDraft(draft, draft)).toBe(false)
  expect(matchesReviewedDraft({ ...draft, productionReviewCurrent: false }, draft)).toBe(false)
})

it('换模型需要复审，旧任务未记录模型时不算变化', () => {
  const withModel = { ...reviewed, clipModel: 'happywan' as const }
  expect(matchesReviewedDraft(withModel, { ...draft, clipModel: 'happywan-prime' })).toBe(false)
  expect(matchesReviewedDraft(withModel, { ...draft, clipModel: 'happywan' })).toBe(true)
  expect(
    matchesReviewedDraft(
      { ...reviewed, clipModel: null },
      { ...draft, clipModel: 'happywan-prime' },
    ),
  ).toBe(true)
})

it('审核过期原因以服务端为准，并补充未送审的修改', () => {
  const review = (status: string, scorecard: unknown = {}) =>
    ({ status, scorecard, running: false }) as unknown as VideoGeneration['scriptReview']
  const done = review('completed')
  expect(reviewStaleReasons({ scriptReview: done, productionReviewCurrent: true })).toEqual([])
  expect(reviewStaleReasons({ scriptReview: done, productionReviewCurrent: true }, true)).toEqual([
    '页面上有未送审的修改',
  ])
  expect(
    reviewStaleReasons({
      scriptReview: done,
      productionReviewCurrent: false,
      productionReviewStaleReasons: ['首帧图已更换', '模型已更改'],
    }),
  ).toEqual(['首帧图已更换', '模型已更改'])
  expect(reviewStaleReasons({ scriptReview: done, productionReviewCurrent: false })).toEqual([
    '素材、分镜或生成设置在审核后有修改',
  ])
  expect(reviewStaleReasons({ scriptReview: review('failed', null) }, true)).toEqual([])
  expect(reviewStaleReasons({ scriptReview: review('pending', null) })).toEqual([])
})

it('剧本、运镜和引导方式发生变化时先复审', () => {
  expect(matchesReviewedDraft(reviewed, { ...draft, script: '修改' })).toBe(false)
  expect(matchesReviewedDraft(reviewed, { ...draft, clipGuideMode: 'first_frame' })).toBe(false)
  expect(
    matchesReviewedDraft(reviewed, {
      ...draft,
      shots: draft.shots.map(shot => ({ ...shot, visual: '环绕' })),
    }),
  ).toBe(false)
})

it('文字不变时新增、改绑、解除文件关联仍需先保存审核', () => {
  const withFile = (imageId: string) => ({
    ...reviewed,
    shots: draft.shots.map(s => ({
      ...s,
      resources: [{ name: '推进', kind: 'prop' as const, imageId }],
    })),
  })
  expect(matchesReviewedDraft(withFile('A'), withFile('A'))).toBe(true)
  expect(matchesReviewedDraft(reviewed, withFile('A'))).toBe(false)
  expect(matchesReviewedDraft(withFile('A'), withFile('B'))).toBe(false)
  expect(matchesReviewedDraft(withFile('A'), draft)).toBe(false)
})
it('手工另起一段会让审核过期，智能分组仅在实际边界变化时重置已有剪辑', () => {
  const shots = [4, 8, 12].map((endSec, index) => ({
    startSec: index * 4,
    endSec,
    caption: '字幕',
    visual: '旋转展示',
  }))
  const smart = { ...reviewed, shots, clipSplitMode: 'smart' as const }
  const marked = {
    ...smart,
    shots: shots.map((s, i) => (i === 2 ? { ...s, startNewGroup: true } : s)),
  }
  expect(matchesReviewedDraft(smart, marked)).toBe(false)
  expect(matchesReviewedDraft(marked, marked)).toBe(true)
  expect(changesEditTimeline(smart, marked)).toBe(true)
  expect(changesEditTimeline(marked, smart)).toBe(true)
  expect(
    changesEditTimeline(smart, { ...smart, shots: shots.map(s => ({ ...s, visual: '向左平移' })) }),
  ).toBe(false)
  expect(
    changesEditTimeline(smart, {
      ...smart,
      shots: shots.map(s => ({ ...s, visual: '字'.repeat(3000) })),
    }),
  ).toBe(true)
  expect(
    changesEditTimeline(
      { ...smart, clipSplitMode: 'per_shot' },
      { ...marked, clipSplitMode: 'per_shot' },
    ),
  ).toBe(false)
  expect(changesEditTimeline(smart, { ...smart, clipSplitMode: 'single' })).toBe(true)
})
