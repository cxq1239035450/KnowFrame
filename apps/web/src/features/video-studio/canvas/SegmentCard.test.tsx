/**
 * @file 分段卡展示测试
 * @description 验证分段时间和真实请求秒数、当前镜头、素材编号及独立视频参考入口，不调用生成服务。
 */
import type { VideoGeneration, VideoShot } from '@knowframe/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { buildCanvasSegments } from './canvas-segments'
import { CanvasSurfaceContext } from './canvas-surface'
import { SegmentCard } from './SegmentCard'

vi.mock('./useCanvasDraftSave', () => ({
  useCanvasDraftSave: () => ({ saving: false, save: vi.fn() }),
}))
vi.mock('../hooks/useRetryMaterialNeed', () => ({ useRetryMaterialNeed: () => ({}) }))

const resource = { imageId: 'ref-1', name: '反应釜车间', kind: 'scene' } as const
const visual = 'Starting frame: workshop. Camera movement: Slow push-in. Ending state: valve.'
const shots: VideoShot[] = [
  { startSec: 0, endSec: 3, caption: 'Reactor lines', visual, resources: [resource] },
  { startSec: 3, endSec: 7, caption: '', visual: '运镜：缓慢上摇' },
]
const generation = {
  shots,
  clipSplitMode: 'smart',
  scriptReview: { running: false },
} as VideoGeneration
const lookup = new Map([
  [
    resource.imageId,
    {
      id: resource.imageId,
      code: 'R1',
      label: resource.name,
      imageUrl: '/r1.png',
      isAiGenerated: false,
    },
  ],
])

function render(currentSec?: number): string {
  const [segment] = buildCanvasSegments(shots)
  return renderToStaticMarkup(
    <CanvasSurfaceContext.Provider value={{ bindings: new Map(), configure: vi.fn() }}>
      <SegmentCard
        generation={generation}
        segment={segment!}
        active
        currentSec={currentSec}
        assetLookup={lookup}
        shotPins={new Map()}
        onDoubleClick={vi.fn()}
      />
    </CanvasSurfaceContext.Provider>,
  )
}

describe('分段卡', () => {
  it('展示合并时长、运镜和字幕，保留悬停原文及图片来源', () => {
    const html = render()
    expect(html).toContain('00:00 – 00:07')
    expect(html).toContain('合并 2 镜 · 请求 7s')
    expect(html).toContain(`title="${visual}">缓慢推进`)
    expect(html).toContain('Reactor lines')
    expect(html).toContain('缓慢上摇')
    expect(html).toContain('R1 · 反应釜车间')
  })

  it('跨镜边界精确定位到下一镜，视频参考和分段详情各自可聚焦', () => {
    const html = render(3)
    expect(html).toContain('aria-pressed="false" aria-label="查看镜头 S1"')
    expect(html).toContain('aria-pressed="true" aria-label="查看镜头 S2"')
    expect(html).toContain('aria-label="P1 添加视频参考"')
    expect(html).toContain('aria-label="查看分段 P1 详情"')
    expect(html).not.toContain('role="button"')
  })
})
