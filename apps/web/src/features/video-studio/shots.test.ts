/**
 * @file 分段字幕与渲染请求测试
 * @description 覆盖手动分组边界、分段时间轴推导、分段与草稿的互转、指定分段的拆分、删除、最短时长和校验，以及渲染与重新生成脚本请求的构造。
 */
import { VIDEO_MAX_SHOTS } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  addShot,
  buildRegenerateRequest,
  buildRenderRequest,
  chainShots,
  removeShot,
  setGroupStart,
  toShotDrafts,
  updateShot,
  validateShots,
} from './shots'

const DRAFT = { title: ' 标题 ', script: ' 脚本 ', videoPrompt: ' 提示词 ', negativePrompt: ' ' }

describe('chainShots', () => {
  it('开始时间首尾相接，最后一段固定到视频结尾', () => {
    const drafts = [
      { endSec: 3, caption: 'a', visual: 'x' },
      { endSec: 7, caption: 'b', visual: 'y' },
    ]
    expect(chainShots(drafts, 10)).toEqual([
      { startSec: 0, endSec: 3, caption: 'a', visual: 'x' },
      { startSec: 3, endSec: 10, caption: 'b', visual: 'y' },
    ])
  })

  it('分段转为草稿时只保留结束时间、字幕与画面，再推导回分段', () => {
    const shots = [
      { startSec: 0, endSec: 4, caption: 'a', visual: 'x' },
      { startSec: 4, endSec: 10, caption: 'b', visual: 'y' },
    ]
    const drafts = toShotDrafts(shots, 10)
    expect(drafts).toEqual([
      { endSec: 4, caption: 'a', visual: 'x' },
      { endSec: 10, caption: 'b', visual: 'y' },
    ])
    expect(chainShots(drafts, 10)).toEqual(shots)
  })

  it('没有分段时补一段覆盖整条视频', () => {
    expect(toShotDrafts([], 8)).toEqual([{ endSec: 8, caption: '', visual: '' }])
  })
})

describe('addShot / removeShot / updateShot', () => {
  it('新分段从最后一段中点切开', () => {
    const drafts = addShot([{ endSec: 10, caption: '', visual: '' }], 10)
    expect(drafts.map(d => d.endSec)).toEqual([5, 10])
    expect(addShot(drafts, 10).map(d => d.endSec)).toEqual([5, 7.5, 10])
  })

  it('分段数不超过上限，至少保留一段', () => {
    let drafts = toShotDrafts([], 120)
    for (let i = 0; i < VIDEO_MAX_SHOTS + 2; i += 1) drafts = addShot(drafts, 120)
    expect(drafts).toHaveLength(VIDEO_MAX_SHOTS)
    expect(removeShot([{ endSec: 5, caption: '', visual: '' }], 0)).toHaveLength(1)
    expect(removeShot(drafts, 0)).toHaveLength(VIDEO_MAX_SHOTS - 1)
  })

  it('在指定分段中间拆分，保留原字幕与描述，新增段为空且相邻段不变', () => {
    const drafts = [
      { endSec: 1.5, caption: '甲', visual: '开头' },
      { endSec: 4.5, caption: '乙', visual: '中段' },
      { endSec: 6, caption: '丙', visual: '结尾' },
    ]
    const before = structuredClone(drafts)
    const result = addShot(drafts, 6, 1)
    expect(chainShots(result, 6)).toEqual([
      { startSec: 0, endSec: 1.5, caption: '甲', visual: '开头' },
      { startSec: 1.5, endSec: 3, caption: '乙', visual: '中段' },
      { startSec: 3, endSec: 4.5, caption: '', visual: '' },
      { startSec: 4.5, endSec: 6, caption: '丙', visual: '结尾' },
    ])
    expect(drafts).toEqual(before)
  })

  it('末段只有 0.1 秒时自动选最长段，明确指定末段或无效索引时不拆', () => {
    const drafts = [2, 9.9, 10].map(endSec => ({ endSec, caption: '', visual: '' }))
    const auto = addShot(drafts, 10)
    expect(auto.map(s => s.endSec)).toEqual([2, 6, 9.9, 10])
    expect(validateShots(chainShots(auto, 10), 10)).toBeNull()
    for (const index of [-1, 2, 3]) expect(addShot(drafts, 10, index)).toEqual(drafts)
  })

  it('0.2 秒可均分为两段 0.1 秒，不能再分成零时长片段', () => {
    const drafts = toShotDrafts([], 0.2)
    const shortest = addShot(drafts, 0.2)
    expect(shortest.map(s => s.endSec)).toEqual([0.1, 0.2])
    expect(addShot(shortest, 0.2)).toEqual(shortest)
    expect(validateShots(chainShots(shortest, 0.2), 0.2)).toBeNull()
    const tail = [9.8, 10].map(endSec => ({ endSec, caption: '', visual: '' }))
    expect(addShot(tail, 10, 1).map(s => s.endSec)).toEqual([9.8, 9.9, 10])
  })

  it.each([
    { index: 0, ends: [5, 8], labels: ['乙', '丙'] },
    { index: 1, ends: [2, 8], labels: ['甲', '丙'] },
    { index: 2, ends: [2, 8], labels: ['甲', '乙'] },
  ])('删除第 $index 个索引后，草稿与重建时间轴均首尾相接', ({ index, ends, labels }) => {
    const drafts = [
      { endSec: 2, caption: '甲', visual: '开头' },
      { endSec: 5, caption: '乙', visual: '中段' },
      { endSec: 8, caption: '丙', visual: '结尾' },
    ]
    const before = structuredClone(drafts)
    const next = removeShot(drafts, index)
    expect(next.map(s => s.endSec)).toEqual(ends)
    expect(next.map(s => s.caption)).toEqual(labels)
    const shots = chainShots(next, 8)
    expect(shots.map(s => [s.startSec, s.endSec])).toEqual([
      [0, ends[0]],
      [ends[0], 8],
    ])
    expect(validateShots(shots, 8)).toBeNull()
    expect(drafts).toEqual(before)
  })

  it('只修改指定分段', () => {
    const drafts = updateShot(toShotDrafts([], 5), 0, { caption: 'hi' })
    expect(drafts[0]?.caption).toBe('hi')
  })
})

describe('validateShots', () => {
  it('结束时间不大于开始时间时报错', () => {
    const shots = chainShots(
      [
        { endSec: 6, caption: '', visual: '' },
        { endSec: 4, caption: '', visual: '' },
        { endSec: 10, caption: '', visual: '' },
      ],
      10,
    )
    expect(validateShots(shots, 10)).toContain('第 2 段')
  })

  it('超出时长时报错', () => {
    expect(validateShots([{ startSec: 0, endSec: 12, caption: '', visual: '' }], 10)).toContain(
      '超出',
    )
  })
})

describe('buildRenderRequest', () => {
  it('去除首尾空白并附带分段', () => {
    const result = buildRenderRequest(DRAFT, [{ endSec: 10, caption: ' c ', visual: ' v ' }], 10)
    expect(result).toEqual({
      ok: true,
      value: {
        title: '标题',
        script: '脚本',
        videoPrompt: '提示词',
        negativePrompt: '',
        shots: [{ startSec: 0, endSec: 10, caption: 'c', visual: 'v' }],
      },
    })
  })

  it('标题或提示词为空时报错，空脚本不发送', () => {
    expect(buildRenderRequest({ ...DRAFT, title: ' ' }, toShotDrafts([], 5), 5)).toEqual({
      ok: false,
      error: '标题和文生视频提示词不能为空。',
    })
    const result = buildRenderRequest({ ...DRAFT, script: '' }, toShotDrafts([], 5), 5)
    expect(result.ok && 'script' in result.value).toBe(false)
  })
})

describe('buildRegenerateRequest', () => {
  it('只有可编辑且填写了修改意见时才发送', () => {
    expect(buildRegenerateRequest(' 更口语化 ', true)).toEqual({ revisionNote: '更口语化' })
    expect(buildRegenerateRequest('更口语化', false)).toEqual({})
    expect(buildRegenerateRequest('  ', true)).toEqual({})
  })
})
describe('手动分组', () => {
  const shots = [4, 8, 12].map((endSec, i) => ({
    startSec: i * 4,
    endSec,
    caption: '字幕',
    visual: '转动瓶身',
  }))
  it('保存和恢复手动分组，不发送关闭的边界或首镜标记', () => {
    const drafts = toShotDrafts(shots, 12)
    const marked = setGroupStart(drafts, 1, true)
    expect(setGroupStart(drafts, 0, true)).toEqual(drafts)
    const body = buildRenderRequest(DRAFT, marked, 12)
    expect(body.ok && body.value.shots?.[1]).toMatchObject({ startNewGroup: true })
    expect(toShotDrafts(chainShots(marked, 12), 12)).toEqual(marked)
    expect(setGroupStart(marked, 1, false)).toEqual(drafts)
    const ignored = chainShots(
      drafts.map((s, i) => ({ ...s, startNewGroup: i === 0 })),
      12,
    )
    expect(ignored).toEqual(shots)
  })
  it('拆镜只让原镜保留手动标记，删除首镜后新首镜清理标记', () => {
    const drafts = setGroupStart(toShotDrafts(shots, 12), 1, true)
    const split = addShot(drafts, 12, 1)
    expect(split[1]?.startNewGroup).toBe(true)
    expect(split[2]).not.toHaveProperty('startNewGroup')
    expect(removeShot(drafts, 0)[0]).not.toHaveProperty('startNewGroup')
    expect(updateShot(drafts, 1, { visual: '倾斜瓶身' })[1]?.startNewGroup).toBe(true)
  })
})
