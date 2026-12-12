/**
 * @file 剪辑时间轴测试
 * @description 验证新旧任务素材选择规则与独立字幕轨的插入、拆分以及时间条边界。
 */
import type { VideoClip } from '@knowframe/shared'
import { describe, it, expect } from 'vitest'
import { initialEdit, sourceSlots, insertCue, splitCue, cueSpan } from './video-edit'
const cue = { startSec: 0, endSec: 3, caption: '初稿' }
const g = {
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
})
