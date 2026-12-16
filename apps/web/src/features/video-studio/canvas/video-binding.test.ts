/**
 * @file 参考关联与创作助手提问测试
 * @description 验证本地数据恢复、失效、时间选区和指定参考维度的边界，防止误带入未选镜头。
 */
import { describe, expect, it } from 'vitest'
import type { VideoAnalysisStoryboard } from '@knowframe/shared'
import { readBindings, referencePrompt, type VideoBinding, bindingKey } from './video-binding'
import type { CanvasSegment } from './canvas-segments'
const ref: VideoBinding = {
  analysisId: '00000000-0000-4000-8000-000000000001',
  title: '推进参考',
  range: [3, 7],
  shotIndices: [1],
  dimensions: ['运镜方式'],
  keep: ['产品外观'],
  note: '速度放缓',
}
const board: VideoAnalysisStoryboard = {
  style: '暖色',
  pacing: '慢节奏',
  audio: '背景声',
  shots: ['拉远', '推进', '环绕'].map((camera, i) => ({
    camera,
    startSec: [0, 3, 7][i]!,
    endSec: [3, 7, 9][i]!,
    shotSize: '近景',
    visual: '人物',
    transition: '淡出',
    caption: null,
  })),
}
describe('本地视频参考', () => {
  it('损坏或区间无效时不带回保存状态，不保留原片地址', () => {
    expect(readBindings('bad input')).toEqual({})
    expect(readBindings(JSON.stringify({ k: { ...ref, range: [5, 3] } }))).toEqual({})
    expect(readBindings(JSON.stringify({ k: { ...ref, mediaUrl: 'private' } }))).toEqual({ k: ref })
  })
  it('分段调整时关联失效', () => {
    const s = { key: 'seg-0', shots: [{ index: 0, startSec: 0, endSec: 3 }] } as CanvasSegment
    expect(bindingKey(s)).not.toBe(bindingKey({ ...s, shots: [{ ...s.shots[0]!, endSec: 7 }] }))
  })
  it('只带入选区覆盖的镜头与勾选的内容', () => {
    const text = referencePrompt(ref, board)
    expect(text).toContain('S2')
    expect(text).toContain('推进')
    expect(text).toContain('保留现有产品外观')
    expect(text).toContain('速度放缓')
    expect(text).not.toMatch(/拉远|环绕|暖色|人物|淡出|近景/)
    expect(referencePrompt({ ...ref, range: [9, 15] }, board)).toBeUndefined()
  })
  it('截断选区时仅描述实际时间段，排除之后的转场', () => {
    const text = referencePrompt(
      { ...ref, dimensions: ['镜头节奏', '光影风格'], range: [4, 6] },
      board,
    )
    expect(text).toContain('4–6秒')
    expect(text).toContain('暖色')
    expect(text).not.toMatch(/推进|淡出/)
  })
})
