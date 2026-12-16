/**
 * @file 画布悬浮上下文检视器测试
 * @description 验证检视器展开时以悬浮 <aside class="kf-canvas-inspector"> 渲染双页签头部（不挂载全屏遮罩抽屉），关闭时不渲染侧栏容器。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { CanvasInspector } from './CanvasInspector'

vi.mock('../hooks/useDraftProposals', () => ({
  useDraftProposals: () => ({
    lastApplied: undefined,
    undoing: false,
    reviewing: undefined,
    undo: vi.fn(),
    clearApplied: vi.fn(),
    close: vi.fn(),
  }),
}))

vi.mock('../api/reference-images.api', () => ({
  useReferenceImages: () => ({ data: { references: [] } }),
}))

vi.mock('./useCanvasDraftSave', () => ({
  useCanvasDraftSave: () => ({ saving: false, save: vi.fn(), reportError: vi.fn() }),
}))

const generation = {
  id: '9b6a3d2e-bd47-4848-bd36-d99c50d80c1b',
  draftRevision: 8,
  running: false,
  scriptReview: { running: false },
  durationSec: 15,
  title: '切断阀',
  script: '正文',
  videoPrompt: 'valve',
  negativePrompt: '',
  clipSplitMode: 'smart',
  shots: [{ startSec: 0, endSec: 5, visual: '车间', caption: 'Shutoff' }],
} as unknown as VideoGeneration

describe('CanvasInspector', () => {
  it('展开时渲染画布内悬浮 aside 容器与可拖拽头部，收起时不渲染', () => {
    const closed = renderToStaticMarkup(
      <CanvasInspector
        generation={generation}
        open={false}
        tab="node"
        target={{ kind: 'script' }}
        onTabChange={vi.fn()}
        onSelectSegment={vi.fn()}
        onAskCopilot={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    expect(closed).not.toContain('kf-canvas-inspector')

    const opened = renderToStaticMarkup(
      <CanvasInspector
        generation={generation}
        open
        tab="node"
        target={{ kind: 'script' }}
        onTabChange={vi.fn()}
        onSelectSegment={vi.fn()}
        onAskCopilot={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    expect(opened).toContain('<aside')
    expect(opened).toContain('kf-canvas-inspector')
    expect(opened).toContain('kf-canvas-inspector__grip')
    expect(opened).toContain('节点属性')
    expect(opened).toContain('创作助手')
    expect(opened).toContain('v8')
    expect(opened).not.toContain('ant-drawer')
  })
})
