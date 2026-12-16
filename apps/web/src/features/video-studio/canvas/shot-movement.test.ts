/**
 * @file 分镜运镜短标题测试
 * @description 验证运镜方向与幅度的提取，避免将起始画面、结束状态或无运镜字段的自由文本识别成运镜。
 */
import { describe, expect, it } from 'vitest'
import { shotMovementTitle } from './shot-movement'

describe('shotMovementTitle', () => {
  it.each([
    ['Gentle, steady handheld documentary push-in toward the subject.', '平稳推进'],
    ['Slow, smooth upward tilt from the base.', '缓慢上摇'],
    ['Subtle, smooth arc slightly left-to-right keeping focus.', '从左向右小幅弧移'],
    ['Slow, grounded pull-back returning to the opening frame.', '缓慢拉远'],
    ['Small right to left arc.', '从右向左小幅弧移'],
    ['Slow pull-back from 蓝色执行器 without shaking.', '缓慢拉远'],
    ['No push-in, hold the current view.', 'No push-in, hold the current view'],
    ['Static shot with no push-in.', '固定机位'],
    ['Rack focus to the dial.', 'Rack focus to the dial'],
  ])('提取 %s', (move, expected) => {
    const visual =
      'Starting frame: Close-up. Camera movement: ' + move + ' Ending state: Pull back.'
    expect(shotMovementTitle(visual)).toBe(expected)
  })

  it('中文运镜沿用原文且移除尾部段落', () => {
    expect(shotMovementTitle('画面：阀杆。\n运镜：沿阀杆缓慢上摇。\n结束状态：全景')).toBe(
      '沿阀杆缓慢上摇',
    )
    expect(shotMovementTitle('运镜: 低机位跟拍，停留一秒。光线：自然光')).toBe(
      '低机位跟拍，停留一秒',
    )
  })

  it('空运镜和零散描述不补写运镜', () => {
    expect(shotMovementTitle('运镜：结束状态：固定镜头')).toBeUndefined()
    expect(shotMovementTitle('Starting frame: steady push-in.')).toBeUndefined()
  })
})
