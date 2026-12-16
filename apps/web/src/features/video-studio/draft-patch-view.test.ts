/**
 * @file 草稿修改提案审阅视图测试
 * @description 验证由任务取出草稿快照、默认勾选（冲突与过期项不勾选）、按镜头分组的原值与新值、冲突项选择用提案覆盖后可勾选、统计已选 / 冲突 / 过期数，以及应用结果组装为创作助手来源的保存请求。
 */
import {
  type StoredDraftPatchOp,
  VideoClipGuideMode,
  VideoClipSplitMode,
  VideoDraftSource,
  type VideoGeneration,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildCopilotSaveBody,
  defaultSelection,
  draftSnapshotOf,
  previewProposal,
} from './draft-patch-view'

const IMAGE_A = '11111111-1111-4111-8111-111111111111'

const generation = (overrides: Partial<VideoGeneration> = {}) =>
  ({
    title: '外贸螺栓',
    script: '脚本',
    videoPrompt: '提示词',
    negativePrompt: 'on-screen text',
    clipAudio: false,
    captionsEnabled: true,
    clipResolution: undefined,
    clipModel: null,
    clipSplitMode: VideoClipSplitMode.PER_SHOT,
    clipGuideMode: VideoClipGuideMode.REFERENCE,
    draftRevision: 3,
    durationSec: 10,
    attempt: 1,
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
    ...overrides,
  }) as VideoGeneration

const ops: StoredDraftPatchOp[] = [
  {
    op: 'shot.update',
    id: 'o1',
    shot: 3,
    caption: 'A2-70 stainless.',
    before: { caption: 'Our bolts are strong.' },
  },
  {
    op: 'shot.update',
    id: 'o2',
    shot: 1,
    caption: 'Since 1998',
    before: { caption: 'Old caption' },
  },
  { op: 'shot.unbindImage', id: 'o3', shot: 2, image: 'R1', imageId: IMAGE_A },
  { op: 'shot.remove', id: 'o4', shot: 3 },
]
const proposal = { baseRevision: 3, rationale: '按审核意见', ops }

describe('draftSnapshotOf', () => {
  it('未设置的画质与模型为 null', () => {
    expect(draftSnapshotOf(generation())).toMatchObject({ clipResolution: null, clipModel: null })
  })
})

describe('previewProposal', () => {
  it('冲突项默认不勾选，按镜头分组列出原值与新值', () => {
    expect([...defaultSelection(generation(), proposal)]).toEqual(['o1', 'o3', 'o4'])
    const preview = previewProposal(generation(), proposal)
    expect(preview).toMatchObject({ total: 4, selectedCount: 3, conflictCount: 1, staleCount: 0 })
    expect(preview.groups.map(group => group.group)).toEqual(['镜头 3', '镜头 1', '镜头 2'])
    expect(preview.groups[0]!.items[0]!.changes).toEqual([
      { label: '字幕', before: 'Our bolts are strong.', after: 'A2-70 stainless.' },
    ])
    expect(preview.groups[0]!.items[1]!.changes).toEqual([
      { label: '删除镜头', before: '工人介绍', after: null },
    ])
    expect(preview.groups[2]!.items[0]!.changes).toEqual([
      { label: '配图', before: 'R1 螺栓', after: null },
    ])
    const conflict = preview.groups[1]!.items[0]!
    expect(conflict).toMatchObject({ conflict: true, selectable: false, checked: false })
    expect(preview.result.error).toBeNull()
    expect(preview.result.draft.shots).toHaveLength(2)
  })

  it('选择用提案覆盖后冲突项可勾选并应用', () => {
    const overrides = new Set(['o2'])
    const preview = previewProposal(generation(), proposal, {
      selected: new Set(['o2']),
      overrides,
    })
    expect(preview.groups[1]!.items[0]).toMatchObject({
      conflict: true,
      selectable: true,
      checked: true,
    })
    expect(preview.selectedCount).toBe(1)
    expect(preview.result.appliedOpIds).toEqual(['o2'])
    expect(preview.result.draft.shots[0]!.caption).toBe('Since 1998')
  })

  it('草稿版本变化后结构性修改过期', () => {
    const preview = previewProposal(generation({ draftRevision: 4 }), proposal)
    expect(preview.staleCount).toBe(1)
    expect(preview.groups[0]!.items[1]).toMatchObject({ outcome: 'stale', selectable: false })
  })
})

describe('buildCopilotSaveBody', () => {
  it('带轮次、草稿版本与创作助手来源，null 的画质与模型不传', () => {
    const g = generation()
    const body = buildCopilotSaveBody(g, draftSnapshotOf(g))
    expect(body).toMatchObject({
      attempt: 1,
      draftRevision: 3,
      source: VideoDraftSource.COPILOT,
      negativePrompt: 'on-screen text',
    })
    expect(body).not.toHaveProperty('clipResolution')
    expect(body).not.toHaveProperty('clipModel')
    expect(
      buildCopilotSaveBody({ ...g, draftRevision: undefined }, draftSnapshotOf(g)),
    ).toBeUndefined()
  })
})
