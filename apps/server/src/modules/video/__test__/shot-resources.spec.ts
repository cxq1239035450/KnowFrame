/**
 * @file 分镜资源工具测试
 * @description 验证首帧起拍时第 1 段包含的分镜：逐镜拆分只有第 1 个分镜，智能分段按合并后的第 1 段计算，整段生成包含全部分镜，参考图引导时为空。
 */
import { VideoClipGuideMode, VideoClipSplitMode, type VideoShot } from '@knowframe/shared'
import { firstFrameLockedShots } from '../clips/shot-resources'

const shot = (startSec: number, endSec: number, extra: Partial<VideoShot> = {}): VideoShot => ({
  startSec,
  endSec,
  visual: 'v',
  caption: '',
  ...extra,
})

describe('firstFrameLockedShots', () => {
  const shots = [shot(0, 2), shot(2, 4), shot(4, 8, { startNewGroup: true })]

  it('参考图引导时没有锁定的分镜', () => {
    expect(
      firstFrameLockedShots(shots, VideoClipSplitMode.SMART, VideoClipGuideMode.REFERENCE),
    ).toEqual([])
    expect(firstFrameLockedShots(shots, VideoClipSplitMode.SMART, null)).toEqual([])
  })

  it('按生成方式返回第 1 段包含的分镜', () => {
    const firstFrame = VideoClipGuideMode.FIRST_FRAME
    expect(firstFrameLockedShots(shots, VideoClipSplitMode.PER_SHOT, firstFrame)).toEqual([0])
    expect(firstFrameLockedShots(shots, VideoClipSplitMode.SMART, firstFrame)).toEqual([0, 1])
    expect(firstFrameLockedShots(shots, VideoClipSplitMode.SINGLE, firstFrame)).toEqual([0, 1, 2])
    expect(firstFrameLockedShots([], VideoClipSplitMode.PER_SHOT, firstFrame)).toEqual([])
  })
})
