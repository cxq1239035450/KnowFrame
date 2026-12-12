/**
 * @file 分段字幕与渲染请求测试
 * @description 覆盖分段时间轴推导、分段与草稿的互转、增删分段、校验，以及渲染与重新生成脚本请求的构造。
 */
import { VIDEO_MAX_SHOTS } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  addShot,
  buildRegenerateRequest,
  buildRenderRequest,
  chainShots,
  removeShot,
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
    let drafts = toShotDrafts([], 30)
    for (let i = 0; i < VIDEO_MAX_SHOTS + 2; i += 1) drafts = addShot(drafts, 30)
    expect(drafts).toHaveLength(VIDEO_MAX_SHOTS)
    expect(removeShot([{ endSec: 5, caption: '', visual: '' }], 0)).toHaveLength(1)
    expect(removeShot(drafts, 0)).toHaveLength(VIDEO_MAX_SHOTS - 1)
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
