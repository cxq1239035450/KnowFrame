/**
 * @file 拍摄设定和切点提示测试
 * @description 覆盖自由提示词保留、配置替换、清空与亮度异常的本地判断。
 */
import { expect, it } from 'vitest'
import { readDirection, applyDirection } from '@knowframe/shared'
import { cutWarnings } from './continuity'

it('更新全局设定保留原提示词且不叠加历史版本', () => {
  const first = applyDirection('  机房慢推', { 场景与布局: '机房', 禁止事项: '不要水印' })
  expect(readDirection(first)).toEqual({ 场景与布局: '机房', 禁止事项: '不要水印' })
  const second = applyDirection(first, { 场景与布局: '车间' })
  expect(second).not.toContain('不要水印')
  expect(applyDirection(second, {})).toBe('  机房慢推')
})
it('只提示切点的黑场和亮度突变', () => {
  const light = new Uint8ClampedArray([240, 240, 240, 255])
  expect(cutWarnings(light, light)).toEqual([])
  expect(cutWarnings(light, new Uint8ClampedArray(4))).toHaveLength(2)
})
