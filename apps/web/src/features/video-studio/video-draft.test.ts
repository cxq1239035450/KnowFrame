/**
 * @file 草稿保存与历史版本展示测试
 * @description 验证保存草稿请求只保留草稿字段并附带轮次与草稿版本号、旧服务端不提供草稿历史、识别草稿版本冲突错误，以及历史版本与当前草稿的对比文字。
 */
import { ErrorCode, type VideoDraftSnapshot, VideoDraftSource } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/request'
import {
  buildDraftSaveBody,
  describeSnapshot,
  DRAFT_SOURCE_LABEL,
  isDraftConflict,
  snapshotDifferences,
  supportsDraftHistory,
} from './video-draft'

const shot = { startSec: 0, endSec: 5, visual: '开箱', caption: '开箱' }
const snapshot: VideoDraftSnapshot = {
  title: '标题',
  script: '脚本',
  shots: [shot, { startSec: 5, endSec: 10, visual: '佩戴', caption: '佩戴' }],
  videoPrompt: 'prompt',
  negativePrompt: '',
  clipAudio: false,
  captionsEnabled: true,
  clipResolution: null,
  clipModel: null,
  clipSplitMode: 'per_shot',
  clipGuideMode: 'reference',
}

describe('buildDraftSaveBody', () => {
  it('去掉付费重做与生成指令，附带当前轮次与草稿版本号', () => {
    const body = buildDraftSaveBody(
      { attempt: 3, draftRevision: 7 },
      {
        title: '新标题',
        shots: [shot],
        clipAudio: true,
        parallelism: 2,
        regenerateClipIds: ['00000000-0000-4000-8000-000000000001'],
        approvedNewShotIndices: [0],
        autoEdit: {},
        attempt: 1,
      },
    )
    expect(body).toEqual({
      title: '新标题',
      shots: [shot],
      clipAudio: true,
      attempt: 3,
      draftRevision: 7,
    })
  })

  it('服务端未返回草稿版本号时不保存，也不显示草稿历史', () => {
    expect(buildDraftSaveBody({ attempt: 1, draftRevision: undefined }, { title: 'x' })).toBe(
      undefined,
    )
    expect(supportsDraftHistory({ draftRevision: undefined })).toBe(false)
    expect(supportsDraftHistory({ draftRevision: 0 })).toBe(true)
  })
})

describe('isDraftConflict', () => {
  it('只把 DRAFT_REVISION_CONFLICT 视为草稿冲突', () => {
    expect(isDraftConflict(new ApiError('冲突', 409, ErrorCode.DRAFT_REVISION_CONFLICT))).toBe(true)
    expect(isDraftConflict(new ApiError('状态', 409, ErrorCode.INVALID_STATE))).toBe(false)
    expect(isDraftConflict(new Error('网络'))).toBe(false)
  })
})

describe('历史版本展示', () => {
  it('每种来源都有中文名称', () => {
    for (const source of Object.values(VideoDraftSource))
      expect(DRAFT_SOURCE_LABEL[source]).toBeTruthy()
  })

  it('提要显示标题与镜头数，标题为空时显示未命名', () => {
    expect(describeSnapshot(snapshot)).toBe('标题 · 2 个镜头')
    expect(describeSnapshot({ ...snapshot, title: ' ' })).toBe('未命名 · 2 个镜头')
  })

  it('逐项列出与当前草稿不同的部分', () => {
    const current = { ...snapshot, negativePrompt: null }
    expect(snapshotDifferences(snapshot, current)).toEqual([])
    expect(
      snapshotDifferences(snapshot, {
        ...current,
        title: '旧标题',
        shots: [shot, { ...shot, startSec: 5, endSec: 10, visual: '旧画面' }],
      }),
    ).toEqual(['标题', '1 个镜头'])
    expect(snapshotDifferences(snapshot, { ...current, script: '旧', shots: [shot] })).toEqual([
      '脚本',
      '镜头数 1 → 2',
    ])
  })
})
