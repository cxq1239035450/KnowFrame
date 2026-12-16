/**
 * @file 草稿修改提案登记测试
 * @description 验证 buildDraftProposal：为每项补全 id 与原值，配图别名解析为本任务参考图资源（沿用已有名称、名称冲突时加别名），以及越界镜头、首帧 / 三视图 / 不存在的别名、与当前内容相同、时长合计不对等情况返回逐项原因。
 */
import {
  type DraftPatchOp,
  VideoClipGuideMode,
  VideoClipSplitMode,
  type VideoDraftSnapshot,
  VideoReferenceOrigin,
  VideoReferenceRole,
} from '@knowframe/shared'
import { buildDraftProposal } from '../studio/draft-proposal'
import type { AliasImageRow } from '../studio/draft-assistant'

const IMAGE_A = '11111111-1111-4111-8111-111111111111'
const IMAGE_B = '22222222-2222-4222-8222-222222222222'
const IMAGE_C = '33333333-3333-4333-8333-333333333333'

const snapshot = (): VideoDraftSnapshot => ({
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

const rows: AliasImageRow[] = [
  {
    id: IMAGE_A,
    role: VideoReferenceRole.REFERENCE,
    origin: VideoReferenceOrigin.UPLOAD,
    seq: 1,
    name: '螺栓特写',
  },
  {
    id: IMAGE_B,
    role: VideoReferenceRole.REFERENCE,
    origin: VideoReferenceOrigin.UPLOAD,
    seq: 2,
    name: '螺栓',
  },
  {
    id: IMAGE_C,
    role: VideoReferenceRole.REFERENCE,
    origin: VideoReferenceOrigin.AI_GENERATED,
    seq: 3,
    name: '工厂外景',
  },
]

const build = (ops: DraftPatchOp[]) =>
  buildDraftProposal({
    snapshot: snapshot(),
    baseRevision: 4,
    durationSec: 10,
    rows,
    rationale: '按审核意见修改',
    ops,
  })

describe('buildDraftProposal', () => {
  it('补全 id 与原值，配图沿用已有名称，新图重名时加别名', () => {
    const result = build([
      { op: 'script.update', title: '新标题' },
      { op: 'shot.update', shot: 3, caption: 'Strong bolts.' },
      { op: 'shot.bindImage', shot: 1, image: 'R1' },
      { op: 'shot.bindImage', shot: 3, image: 'R2' },
      { op: 'shot.bindImage', shot: 1, image: 'M3', kind: 'scene' },
      { op: 'clipSettings.update', clipAudio: true },
    ])
    if (!result.ok) throw new Error(result.errors.join('\n'))
    const { proposal } = result
    expect(proposal.baseRevision).toBe(4)
    expect(proposal.ops.map(op => op.id)).toEqual(['o1', 'o2', 'o3', 'o4', 'o5', 'o6'])
    expect(proposal.ops[0]).toMatchObject({ before: { title: '外贸螺栓' } })
    expect(proposal.ops[1]).toMatchObject({ before: { caption: 'Our bolts are strong.' } })
    expect(proposal.ops[2]).toMatchObject({
      resource: { kind: 'prop', name: '螺栓', imageId: IMAGE_A },
    })
    expect(proposal.ops[3]).toMatchObject({ resource: { name: '螺栓 R2', imageId: IMAGE_B } })
    expect(proposal.ops[4]).toMatchObject({
      resource: { kind: 'scene', name: '工厂外景', imageId: IMAGE_C },
    })
    expect(proposal.ops[5]).toMatchObject({ before: { clipAudio: false } })
  })

  it('越界镜头、首帧 / 三视图 / 不存在的别名返回逐项原因', () => {
    const result = build([
      { op: 'shot.update', shot: 9, caption: 'x' },
      { op: 'shot.bindImage', shot: 1, image: 'F' },
      { op: 'shot.bindImage', shot: 1, image: 'V' },
      { op: 'shot.bindImage', shot: 1, image: 'R9' },
      { op: 'shot.bindImage', shot: 1, image: 'M1' },
    ])
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.errors).toHaveLength(5)
    expect(result.errors[0]).toMatch(/^第 1 项.*没有第 9 镜/)
    expect(result.errors[1]).toContain('首帧图只用于第一段')
    expect(result.errors[2]).toContain('三视图设定图会自动附带')
    expect(result.errors[3]).toContain('本任务没有图片 R9')
    expect(result.errors[4]).toContain('本任务没有图片 M1')
  })

  it('指定的名称已被其他图片使用时报错', () => {
    const result = build([{ op: 'shot.bindImage', shot: 3, image: 'R2', name: '螺栓' }])
    expect(result).toEqual({
      ok: false,
      errors: [expect.stringContaining('名称“螺栓”已被其他图片使用')],
    })
  })

  it('与当前内容相同或时长合计不对时不登记', () => {
    const same = build([{ op: 'shot.update', shot: 1, caption: 'Precision' }])
    expect(same).toEqual({ ok: false, errors: [expect.stringContaining('与当前草稿相同')] })
    const retime = build([{ op: 'shots.retime', durations: [3, 3, 3] }])
    expect(retime.ok).toBe(false)
    if (!retime.ok) expect(retime.errors.join('\n')).toMatch(/时长|合计/)
  })

  it('插入与删除镜头预演通过后登记', () => {
    const result = build([
      {
        op: 'shot.insert',
        after: 1,
        visual: '包装特写',
        caption: 'Packed safe.',
        durationSec: 1.5,
      },
      { op: 'shot.remove', shot: 4 },
    ])
    expect(result.ok).toBe(true)
  })
})
