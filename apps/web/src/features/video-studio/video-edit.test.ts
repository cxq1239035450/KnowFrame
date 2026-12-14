/**
 * @file 剪辑时间轴测试
 * @description 验证逐镜、智能合并和整段的素材选择、组内预览定位、缺片修复、独立字幕插入拆分和提交前校验。
 */
import { VideoClipSplitMode, type VideoClip } from '@knowframe/shared'
import { describe, it, expect } from 'vitest'
import {
  initialEdit,
  sourceSlots,
  insertCue,
  splitCue,
  cueSpan,
  composeWarning,
  previewPosition,
  repairSelection,
  cueError,
} from './video-edit'
const cue = { startSec: 0, endSec: 3, caption: '初稿' }
const g = {
  id: 'g',
  shots: [{ ...cue, visual: '近景' }],
  durationSec: 3,
  clipAudio: false,
  captionsEnabled: true,
  clipSplitMode: 'per_shot' as const,
}
const clip: VideoClip = {
  id: 'a',
  generationId: 'g',
  shotIndex: 0,
  mediaUrl: 'a.mp4',
  audio: false,
  status: 'succeeded',
  durationSec: 3,
  workflowVersion: 'v1',
  createdAt: '2026-01-01T00:00:00Z',
  error: null,
}
describe('剪辑时间轴', () => {
  it('按镜头选择最近成功版本，保留上一次选择，失效的素材不得自动替换', () => {
    const clips: VideoClip[] = [
      clip,
      { ...clip, id: 'b', createdAt: '2026-01-02T00:00:00Z' },
      { ...clip, id: 'c', status: 'failed', createdAt: '2026-01-03T00:00:00Z' },
      { ...clip, id: 'whole', shotIndex: -1 },
      { ...clip, generationId: 'other', id: 'other', createdAt: '2026-03-01T00:00:00Z' },
    ]
    const slots = sourceSlots(g, clips)
    const edit = initialEdit(g, slots)
    expect(edit.clipIds).toEqual(['b'])
    expect(initialEdit({ ...g, edit: { ...edit, clipIds: ['missing'] } }, slots).clipIds).toEqual([
      'missing',
    ])
    expect(
      sourceSlots({ ...g, clipSplitMode: 'single' }, clips)[0]?.versions.map(c => c.id),
    ).toEqual(['whole'])
  })
  it('字幕在整条时间轴等比定位，空白和越界区间不绘制', () => {
    expect(cueSpan({ ...cue, startSec: 1 }, 4)).toEqual({ start: 1, left: '25%', width: '50%' })
    expect(cueSpan({ ...cue, startSec: -1 }, 2)).toEqual({ start: 0, left: '0%', width: '100%' })
    expect(cueSpan({ ...cue, startSec: 3 }, 4)).toBeNull()
    expect(cueSpan(cue, 0)).toBeNull()
  })
  it('智能合并按首末镜选择版本，保留原字幕和组内定位，排除相同起点的其他范围', () => {
    const shots = ['甲', '乙', '丙', '丁'].map((caption, i) => ({
      startSec: i * 3,
      endSec: i * 3 + 3,
      visual: caption,
      caption,
      startNewGroup: i === 2,
    }))
    const task = {
      ...g,
      shots,
      durationSec: 12,
      clipSplitMode: VideoClipSplitMode.SMART,
      clipAudio: true,
    }
    const grouped = { ...clip, id: 'ab', shotEndIndex: 1, audio: true, durationSec: 6 }
    const clips: VideoClip[] = [
      clip,
      { ...grouped, id: 'abc', shotEndIndex: 2 },
      grouped,
      { ...clip, id: 'c', shotIndex: 2 },
      { ...grouped, id: 'cd', shotIndex: 2, shotEndIndex: 3 },
    ]
    const slots = sourceSlots(task, clips)
    expect(slots.map(s => s.versions.map(v => v.id))).toEqual([['ab'], ['cd']])
    expect(sourceSlots(g, clips)[0]?.versions.map(v => v.id)).toEqual(['a'])
    const edit = initialEdit(task, slots)
    expect(edit).toMatchObject({ clipIds: ['ab', 'cd'], keepAudio: true })
    expect(edit.captions.map(c => [c.startSec, c.caption])).toEqual([
      [0, '甲'],
      [3, '乙'],
      [6, '丙'],
      [9, '丁'],
    ])
    expect(previewPosition(slots, 3)).toEqual({ index: 0, offset: 3 })
    expect(previewPosition(slots, 6)).toEqual({ index: 1, offset: 0 })
    expect(previewPosition(slots, 9.2)?.offset).toBeCloseTo(3.2)
    const stale = { ...edit, clipIds: ['a', 'cd'] }
    expect(composeWarning(stale, slots, 12)).toContain('不可用')
    expect(repairSelection(slots, stale.clipIds)).toEqual(['ab', 'cd'])
    expect(composeWarning(edit, sourceSlots(task, clips.slice(0, -1)), 12)).toContain(
      '镜头 3–4 缺少素材',
    )
  })
  it('按空隙插入、拆分，不改变脚本', () => {
    expect(insertCue([cue], 3)).toBeNull()
    expect(insertCue([{ ...cue, startSec: 1 }], 3)?.[0]).toEqual({
      startSec: 0,
      endSec: 1,
      caption: '',
    })
    expect(splitCue([cue], 0)).toEqual([
      { ...cue, endSec: 1.5 },
      { startSec: 1.5, endSec: 3, caption: '' },
    ])
    expect(cue.endSec).toBe(3)
    expect(splitCue([{ ...cue, endSec: 0.1 }], 0)).toBeNull()
  })
  it('跨镜头定位按半开区间处理，整段任务也保留偏移量', () => {
    const twoShots = {
      ...g,
      durationSec: 6,
      shots: [g.shots[0]!, { ...g.shots[0]!, startSec: 3, endSec: 6 }],
    }
    const slots = sourceSlots(twoShots, [])
    expect(previewPosition(slots, 2.5)).toEqual({ index: 0, offset: 2.5 })
    expect(previewPosition(slots, 3)).toEqual({ index: 1, offset: 0 })
    expect(previewPosition(slots, 6)).toBeUndefined()
    expect(previewPosition(slots, -1)).toBeUndefined()
    expect(previewPosition(sourceSlots({ ...twoShots, clipSplitMode: 'single' }, []), 4)).toEqual({
      index: 0,
      offset: 4,
    })
    expect(sourceSlots({ ...twoShots, clipSplitMode: 'single', shots: [] }, [clip])).toEqual([])
  })
  it('缺片与旧版失效分别提示，明确补选时保留有效选择', () => {
    const slots = sourceSlots(g, [clip, { ...clip, id: 'new', createdAt: '2026-03-21T00:00:00Z' }])
    const edit = initialEdit(g, slots)
    const missing = { ...edit, clipIds: ['expired'] }
    expect(composeWarning(edit, slots, 3)).toBeNull()
    expect(composeWarning(missing, slots, 3)).toContain('不可用')
    expect(composeWarning(missing, sourceSlots(g, []), 3)).toContain('缺少素材')
    expect(repairSelection(slots, ['a'])).toEqual(['a'])
    expect(repairSelection(slots, missing.clipIds)).toEqual(['new'])
    expect(missing.clipIds).toEqual(['expired'])
  })
  it('提交前准确指出错误字幕的行号和原因', () => {
    const slots = sourceSlots(g, [clip])
    const edit = initialEdit(g, slots)
    expect(cueError([cue], 0, 3)).toBeNull()
    expect(cueError([{ ...cue, endSec: 0 }], 0, 3)).toContain('晚于')
    expect(cueError([cue], 0, 2)).toContain('2 秒')
    expect(composeWarning({ ...edit, captions: [cue, cue] }, slots, 3)).toContain(
      '第 2 条字幕与第 1 条字幕重叠',
    )
  })
})
