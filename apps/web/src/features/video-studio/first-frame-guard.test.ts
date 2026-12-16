/**
 * @file 首帧起拍第 1 段限制测试
 * @description 覆盖三种生成方式下第 1 段覆盖的分镜、已绑定资源的列出与解除。
 */
import type { VideoShot } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  clearShotResources,
  describeFirstSegmentBindings,
  firstSegmentBindings,
  firstSegmentShotIndices,
  isFirstSegmentShot,
} from './first-frame-guard'

const resource = (name: string) => ({ kind: 'prop' as const, name, imageId: 'img-' + name })
const shots: VideoShot[] = [
  { startSec: 0, endSec: 4, visual: '杯子 A', caption: '', resources: [resource('A')] },
  { startSec: 4, endSec: 8, visual: '杯子 B', caption: '', resources: [resource('B')] },
  { startSec: 8, endSec: 12, visual: '杯子 C', caption: '', startNewGroup: true },
]

describe('首帧起拍第 1 段', () => {
  it('按生成方式计算第 1 段覆盖的分镜', () => {
    expect(firstSegmentShotIndices(shots, 'per_shot')).toEqual([0])
    expect(firstSegmentShotIndices(shots, 'smart')).toEqual([0, 1])
    expect(firstSegmentShotIndices(shots, 'single')).toEqual([0, 1, 2])
    expect(firstSegmentShotIndices([], 'smart')).toEqual([])
    expect(isFirstSegmentShot(shots, 'smart', 2)).toBe(false)
    expect(isFirstSegmentShot(shots, 'single', 2)).toBe(true)
  })

  it('列出第 1 段已绑定的资源', () => {
    const bindings = firstSegmentBindings(shots, 'smart')
    expect(bindings).toEqual([
      { shotIndex: 0, names: ['A'] },
      { shotIndex: 1, names: ['B'] },
    ])
    expect(describeFirstSegmentBindings(bindings)).toBe('镜头 1：A；镜头 2：B')
    expect(firstSegmentBindings(shots, 'per_shot')).toEqual([{ shotIndex: 0, names: ['A'] }])
  })

  it('解除绑定只移除指定分镜的资源，保留正文', () => {
    const cleared = clearShotResources(shots, [0])
    expect(cleared[0]).not.toHaveProperty('resources')
    expect(cleared[0]?.visual).toBe('杯子 A')
    expect(cleared[1]).toBe(shots[1])
    expect(cleared[2]).toBe(shots[2])
  })
})
