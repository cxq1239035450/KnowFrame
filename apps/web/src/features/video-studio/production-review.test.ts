/**
 * @file 生成前审核交互测试
 * @description 只有当前已审版本可以确认生成，改画质和选择重做不影响脚本审核。
 */
import { expect, it } from 'vitest'
import { matchesReviewedDraft, matchesSavedDraft } from './production-review'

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
