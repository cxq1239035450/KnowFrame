/**
 * @file 模拟渲染器测试
 * @description 验证 MockVideoRenderer 对同一输入输出相同的占位字节，并按画幅返回像素尺寸。
 */
import { VideoAspectRatio } from '@knowframe/shared'
import { MockVideoRenderer } from '../media/mock.renderer'
import type { RenderClipInput } from '../media/video-renderer'

describe('MockVideoRenderer', () => {
  const input: RenderClipInput = {
    jobKey: 'gen-1-render-1',
    title: '标题',
    durationSec: 8,
    aspectRatio: VideoAspectRatio.LANDSCAPE,
    shots: [
      { startSec: 0, endSec: 4, visual: 'a', caption: '第一句' },
      { startSec: 4, endSec: 8, visual: 'b', caption: '第二句' },
    ],
    videoPrompt: 'prompt',
  }

  it('同一输入输出相同的占位数据', async () => {
    const renderer = new MockVideoRenderer()
    const first = await renderer.render(input)
    const second = await renderer.render(input)
    expect(first.video.toString('utf8')).toBe('MOCK-CLIP:8s:16:9:标题:第一句|第二句')
    expect(second).toEqual(first)
    expect(first).toMatchObject({
      contentType: 'video/mp4',
      width: 1280,
      height: 720,
      engine: 'mock',
      durationMs: 0,
    })
  })
})
