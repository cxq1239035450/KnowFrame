/**
 * @file 草稿修改提案测试
 * @description 验证提案入参与提案结果请求的校验，以及 applyDraftPatch 对每种修改项的预演：字段修改、冲突与覆盖、结构性修改在版本变化后过期、插入删除移动后的时间轴、调整时长的合计校验、配图绑定与移除、同名配图冲突、未勾选的项跳过，并覆盖修改项说明文字。
 */
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  applyDraftPatch,
  describeDraftPatchOp,
  DraftPatchOpOutcome,
  ProposeVideoDraftPatchToolArgsSchema,
  RecordAssistantProposalRequestSchema,
  type StoredDraftPatchOp,
  VideoClipGuideMode,
  VideoClipSplitMode,
  type VideoDraftSnapshot,
  VideoDraftProposalSchema,
} from '../index'

const IMAGE_A = '11111111-1111-4111-8111-111111111111'
const IMAGE_B = '22222222-2222-4222-8222-222222222222'

const draft = (): VideoDraftSnapshot => ({
  title: '外贸螺栓',
  script: '脚本',
  videoPrompt: '提示词',
  negativePrompt: 'on-screen text',
  clipAudio: false,
  captionsEnabled: true,
  clipResolution: null,
  clipModel: null,
  clipSplitMode: VideoClipSplitMode.PER_SHOT,
  clipGuideMode: VideoClipGuideMode.REFERENCE,
  shots: [
    { startSec: 0, endSec: 4, visual: '车间全景', caption: 'Precision' },
    {
      startSec: 4,
      endSec: 7,
      visual: '螺栓堆叠',
      caption: 'Built for you',
      resources: [{ kind: 'prop', name: '螺栓', imageId: IMAGE_A }],
    },
    { startSec: 7, endSec: 10, visual: '工人介绍', caption: 'Our bolts are strong.' },
  ],
})

const run = (
  ops: StoredDraftPatchOp[],
  options: Partial<Parameters<typeof applyDraftPatch>[2]> = {},
  base = draft(),
) =>
  applyDraftPatch(
    base,
    { baseRevision: 3, ops },
    { currentRevision: 3, durationSec: 10, ...options },
  )

describe('提案入参', () => {
  it('能转换为 JSON Schema，图片别名统一规整，最多 30 项', () => {
    expect(() =>
      z.toJSONSchema(ProposeVideoDraftPatchToolArgsSchema, { io: 'input' }),
    ).not.toThrow()
    const parsed = ProposeVideoDraftPatchToolArgsSchema.parse({
      rationale: '按审核意见修改',
      ops: [{ op: 'shot.bindImage', shot: 3, image: '@r7' }],
    })
    expect(parsed.ops[0]).toEqual({ op: 'shot.bindImage', shot: 3, image: 'R7' })
    const tooMany = Array.from({ length: 31 }, () => ({ op: 'shot.remove', shot: 1 }))
    expect(
      ProposeVideoDraftPatchToolArgsSchema.safeParse({ rationale: 'x', ops: tooMany }).success,
    ).toBe(false)
    expect(
      ProposeVideoDraftPatchToolArgsSchema.safeParse({
        rationale: 'x',
        ops: [{ op: 'publish.update', caption: 'x' }],
      }).success,
    ).toBe(false)
  })

  it('登记后的提案需要每项 id 与基础版本', () => {
    expect(
      VideoDraftProposalSchema.safeParse({
        baseRevision: 3,
        rationale: 'x',
        ops: [{ op: 'shot.remove', shot: 2 }],
      }).success,
    ).toBe(false)
  })

  it('提案结果：应用至少一项，放弃不能带修改项', () => {
    const ok = RecordAssistantProposalRequestSchema.safeParse({
      decision: 'applied',
      appliedOpIds: ['o1'],
      draftRevision: 4,
    })
    expect(ok.success).toBe(true)
    expect(
      RecordAssistantProposalRequestSchema.safeParse({
        decision: 'applied',
        appliedOpIds: [],
        draftRevision: 4,
      }).success,
    ).toBe(false)
    expect(
      RecordAssistantProposalRequestSchema.safeParse({
        decision: 'dismissed',
        appliedOpIds: ['o1'],
        draftRevision: 4,
      }).success,
    ).toBe(false)
  })
})

describe('applyDraftPatch 字段修改', () => {
  const update: StoredDraftPatchOp = {
    id: 'o1',
    op: 'shot.update',
    shot: 3,
    visual: '微距螺纹',
    caption: 'A2-70 stainless.',
    omitProductSheet: true,
    before: { visual: '工人介绍', caption: 'Our bolts are strong.', omitProductSheet: false },
  }

  it('当前值与原值一致时应用', () => {
    const result = run([update])
    expect(result.error).toBeNull()
    expect(result.results).toEqual([{ id: 'o1', outcome: 'applied', changed: true }])
    expect(result.draft.shots[2]).toEqual({
      startSec: 7,
      endSec: 10,
      visual: '微距螺纹',
      caption: 'A2-70 stainless.',
      omitProductSheet: true,
    })
  })

  it('用户之后又改过字段时为冲突，选择覆盖后应用', () => {
    const base = draft()
    base.shots[2] = { ...base.shots[2]!, caption: 'Ships in 15 days.' }
    const conflicted = run([update], {}, base)
    expect(conflicted.results[0]).toMatchObject({
      outcome: 'conflict',
      reason: '字幕在提案之后被改过',
    })
    expect(conflicted.draft.shots[2]?.caption).toBe('Ships in 15 days.')
    const overridden = run([update], { overrides: new Set(['o1']) }, base)
    expect(overridden.results[0]?.outcome).toBe('applied')
    expect(overridden.draft.shots[2]?.caption).toBe('A2-70 stainless.')
  })

  it('字段修改不受草稿版本变化影响，镜头不存在时不能应用', () => {
    expect(run([update], { currentRevision: 5 }).results[0]?.outcome).toBe('applied')
    const missing = run([{ ...update, shot: 9 }])
    expect(missing.results[0]).toMatchObject({ outcome: 'invalid', reason: '没有第 9 镜' })
  })

  it('脚本与镜头生成设置修改，没有变化时 changed 为 false', () => {
    const result = run([
      { id: 'o1', op: 'script.update', title: '新标题', before: { title: '外贸螺栓' } },
      { id: 'o2', op: 'clipSettings.update', clipAudio: false, before: { clipAudio: false } },
    ])
    expect(result.draft.title).toBe('新标题')
    expect(result.results[1]).toEqual({ id: 'o2', outcome: 'applied', changed: false })
    expect(run([{ id: 'o1', op: 'script.update', before: {} }]).results[0]?.outcome).toBe('invalid')
  })
})

describe('applyDraftPatch 结构性修改', () => {
  it('插入镜头从前一镜分出时长，时间轴首尾相接', () => {
    const result = run([
      {
        id: 'o1',
        op: 'shot.insert',
        after: 1,
        visual: '螺纹特写',
        caption: 'Detail',
        durationSec: 1.5,
      },
    ])
    expect(result.error).toBeNull()
    expect(result.draft.shots.map(s => [s.startSec, s.endSec])).toEqual([
      [0, 2.5],
      [2.5, 4],
      [4, 7],
      [7, 10],
    ])
    expect(result.draft.shots[1]?.visual).toBe('螺纹特写')
  })

  it('插入时前一镜不够分出时长则不能应用', () => {
    const result = run([
      { id: 'o1', op: 'shot.insert', after: 2, visual: 'x', caption: '', durationSec: 3 },
    ])
    expect(result.results[0]?.outcome).toBe('invalid')
  })

  it('删除镜头把时长并入前一镜，删除第 1 镜并入下一镜', () => {
    expect(run([{ id: 'o1', op: 'shot.remove', shot: 2 }]).draft.shots.map(s => s.endSec)).toEqual([
      7, 10,
    ])
    const first = run([{ id: 'o1', op: 'shot.remove', shot: 1 }]).draft.shots
    expect(first.map(s => [s.startSec, s.endSec, s.visual])).toEqual([
      [0, 7, '螺栓堆叠'],
      [7, 10, '工人介绍'],
    ])
  })

  it('移动镜头时长随镜头移动', () => {
    const shots = run([{ id: 'o1', op: 'shot.move', shot: 1, to: 3 }]).draft.shots
    expect(shots.map(s => [s.visual, s.startSec, s.endSec])).toEqual([
      ['螺栓堆叠', 0, 3],
      ['工人介绍', 3, 6],
      ['车间全景', 6, 10],
    ])
  })

  it('调整时长必须覆盖全部镜头且合计等于任务时长', () => {
    const ok = run([{ id: 'o1', op: 'shots.retime', durations: [3, 3, 4] }])
    expect(ok.draft.shots.map(s => s.endSec)).toEqual([3, 6, 10])
    expect(run([{ id: 'o1', op: 'shots.retime', durations: [3, 3] }]).results[0]?.outcome).toBe(
      'invalid',
    )
    expect(run([{ id: 'o1', op: 'shots.retime', durations: [3, 3, 3] }]).results[0]?.reason).toBe(
      '镜头时长合计 9 秒，任务时长是 10 秒',
    )
  })

  it('草稿版本变化后结构性修改过期，字段修改照常', () => {
    const result = run(
      [
        { id: 'o1', op: 'shot.remove', shot: 2 },
        { id: 'o2', op: 'shot.update', shot: 1, caption: 'New', before: { caption: 'Precision' } },
      ],
      { currentRevision: 4 },
    )
    expect(result.results.map(r => r.outcome)).toEqual([
      DraftPatchOpOutcome.STALE,
      DraftPatchOpOutcome.APPLIED,
    ])
    expect(result.draft.shots).toHaveLength(3)
    expect(result.appliedOpIds).toEqual(['o2'])
  })

  it('长片每镜不能超过 45 秒', () => {
    const long = draft()
    long.shots = [
      { startSec: 0, endSec: 30, visual: 'a', caption: '' },
      { startSec: 30, endSec: 60, visual: 'b', caption: '' },
    ]
    const result = run([{ id: 'o1', op: 'shot.remove', shot: 2 }], { durationSec: 60 }, long)
    expect(result.error).toBe('第 1 镜 60 秒，长片每镜不能超过 45 秒')
  })
})

describe('applyDraftPatch 配图', () => {
  const resource = { kind: 'prop' as const, name: '螺纹微距', imageId: IMAGE_B }

  it('绑定与移除配图，重复绑定不改变草稿', () => {
    const result = run([
      { id: 'o1', op: 'shot.bindImage', shot: 3, image: 'R7', resource },
      { id: 'o2', op: 'shot.unbindImage', shot: 2, image: 'R2', imageId: IMAGE_A },
      { id: 'o3', op: 'shot.bindImage', shot: 3, image: 'R7', resource },
    ])
    expect(result.error).toBeNull()
    expect(result.draft.shots[2]?.resources).toEqual([resource])
    expect(result.draft.shots[1]?.resources).toBeUndefined()
    expect(result.results[2]).toEqual({ id: 'o3', outcome: 'applied', changed: false })
  })

  it('同名但不是同一张图时整份提案不能应用', () => {
    const result = run([
      {
        id: 'o1',
        op: 'shot.bindImage',
        shot: 3,
        image: 'R7',
        resource: { ...resource, name: '螺栓' },
      },
    ])
    expect(result.error).toBe('第 3 镜的配图“螺栓”与其他镜头的同名配图不是同一张图')
  })
})

describe('applyDraftPatch 勾选与说明', () => {
  it('未勾选的项跳过，不修改原草稿', () => {
    const base = draft()
    const result = run(
      [
        { id: 'o1', op: 'shot.remove', shot: 1 },
        { id: 'o2', op: 'script.update', title: '新', before: { title: '外贸螺栓' } },
      ],
      { selected: new Set(['o2']) },
      base,
    )
    expect(result.results[0]?.outcome).toBe('skipped')
    expect(result.draft.shots).toHaveLength(3)
    expect(base.title).toBe('外贸螺栓')
  })

  it('修改项说明', () => {
    expect(describeDraftPatchOp({ op: 'shot.update', shot: 3, visual: 'x', caption: 'y' })).toBe(
      '镜头 3 画面、字幕',
    )
    expect(
      describeDraftPatchOp({
        op: 'shot.insert',
        after: 0,
        visual: 'x',
        caption: '',
        durationSec: 1,
      }),
    ).toBe('在最前面插入镜头')
    expect(describeDraftPatchOp({ op: 'shot.bindImage', shot: 3, image: 'R7' })).toBe(
      '镜头 3 配图：绑定 R7',
    )
    expect(describeDraftPatchOp({ op: 'clipSettings.update', clipAudio: true })).toBe(
      '镜头生成设置：原生声音',
    )
  })
})
