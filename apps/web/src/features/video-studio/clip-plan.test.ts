/**
 * @file 生成前镜头确认清单测试
 * @description 验证重新付费范围、失败镜头显式重试、未知请求保护和素材时长汇总。
 */
import type { VideoClipPlan } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import { clipPlanSummary, selectableClip } from './clip-plan'

const plan: VideoClipPlan = {
  items: [
    { shotIndex: 0, durationSec: 2, action: 'create', clipId: null },
    { shotIndex: 1, durationSec: 2, action: 'reuse', clipId: 'saved' },
    { shotIndex: 2, durationSec: 3, action: 'failed', clipId: 'failure' },
    { shotIndex: 3, durationSec: 3, action: 'unknown', clipId: 'pending' },
    { shotIndex: 4, durationSec: 2, action: 'resume', clipId: 'working' },
  ],
}

describe('确认生成计划', () => {
  it('默认只授权新镜头，失败需要单独确认，未决任务不进入重做范围', () => {
    expect(plan.items.filter(selectableClip).map(i => i.clipId)).toEqual(['saved', 'failure'])
    expect(clipPlanSummary(plan, ['expired', 'pending', 'working'])).toEqual({
      create: 1,
      reuse: 1,
      failed: 1,
      unknown: 1,
      pending: 1,
      sourceSeconds: 12,
      regenerateClipIds: [],
      approvedNewShotIndices: [0],
    })
  })
  it('只授权用户勾选的重做、重试及原计划中的新镜头，忽略重复和过期的选择', () => {
    expect(
      clipPlanSummary(plan, ['expired', 'saved', 'saved', 'failure', 'working']),
    ).toMatchObject({
      create: 1,
      reuse: 0,
      failed: 0,
      pending: 1,
      regenerateClipIds: ['saved', 'failure'],
      approvedNewShotIndices: [0, 1, 2],
    })
  })
  it('整段复用时传空授权，明确重做时保留整段标识', () => {
    const whole = { shotIndex: -1, durationSec: 10, action: 'reuse', clipId: 'whole' } as const
    expect(clipPlanSummary({ items: [whole] }, []).approvedNewShotIndices).toEqual([])
    expect(clipPlanSummary({ items: [whole] }, ['whole']).approvedNewShotIndices).toEqual([-1])
    expect(clipPlanSummary({ items: [{ ...whole, action: 'redo' }] }, [])).toMatchObject({
      regenerateClipIds: ['whole'],
      approvedNewShotIndices: [-1],
    })
  })
})
it('分组素材按整段勾选，计费授权只携带每段的起始镜头编号', () => {
  const grouped: VideoClipPlan = {
    items: [
      { shotIndex: 0, shotEndIndex: 2, durationSec: 12, action: 'reuse', clipId: 'saved' },
      { shotIndex: 3, shotEndIndex: 5, durationSec: 9, action: 'create', clipId: null },
      { shotIndex: 6, shotEndIndex: 7, durationSec: 6, action: 'failed', clipId: 'failed' },
    ],
  }
  expect(clipPlanSummary(grouped, [])).toMatchObject({
    create: 1,
    reuse: 1,
    failed: 1,
    approvedNewShotIndices: [3],
  })
  expect(clipPlanSummary(grouped, ['saved', 'failed'])).toMatchObject({
    sourceSeconds: 27,
    regenerateClipIds: ['saved', 'failed'],
    approvedNewShotIndices: [0, 3, 6],
    reuse: 0,
    failed: 0,
  })
})
