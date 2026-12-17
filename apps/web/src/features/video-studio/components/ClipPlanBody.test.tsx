/**
 * @file 生成计划详情区渲染测试
 * @description 验证四宫格语义指标卡、分段衔接说明与紧凑调度区渲染正确，且不再包含单价估算输入与计费免责声明文案。
 */
import {
  VideoClipGuideMode,
  VideoClipModel,
  VideoClipPlanAction,
  VideoClipResolution,
  VideoClipSplitMode,
  type RenderVideoRequest,
  type VideoClipPlan,
  type VideoGeneration,
} from '@knowframe/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { clipPlanSummary } from '../clip-plan'
import { ClipPlanBody } from './ClipPlanBody'

const generation = {
  id: '9b6a3d2e-bd47-4848-bd36-d99c50d80c1b',
  durationSec: 15,
  shots: [
    { startSec: 0, endSec: 7, visual: '车间全景', caption: 'S1' },
    { startSec: 7, endSec: 15, visual: '阀门特写', caption: 'S2', entryGuide: 'tail' },
  ],
} as unknown as VideoGeneration

const body: RenderVideoRequest = {
  title: '切断阀',
  videoPrompt: 'valve',
  negativePrompt: '',
  shots: generation.shots,
  clipResolution: VideoClipResolution.P720,
  clipModel: VideoClipModel.HAPPYWAN,
  clipSplitMode: VideoClipSplitMode.SMART,
  clipGuideMode: VideoClipGuideMode.REFERENCE,
  clipAudio: true,
}

const plan: VideoClipPlan = {
  items: [
    { shotIndex: 0, durationSec: 7, action: VideoClipPlanAction.REUSE, clipId: 'clip-1' },
    { shotIndex: 1, durationSec: 8, action: VideoClipPlanAction.CREATE, clipId: null },
  ],
}

describe('ClipPlanBody', () => {
  it('展示四宫格语义指标与分段衔接摘要，且不包含费用单价与计费说明文字', () => {
    const summary = clipPlanSummary(plan, [])
    const html = renderToStaticMarkup(
      <ClipPlanBody
        generation={generation}
        body={body}
        data={plan}
        summary={summary}
        roots={1}
        maxLanes={1}
        lanes={1}
        seconds={8}
        overBudget={false}
        auto={false}
        finish={{}}
        selected={[]}
        pending={false}
        onParallelismChange={vi.fn()}
        onAutoChange={vi.fn()}
        onFinishChange={vi.fn()}
        onToggleClip={vi.fn()}
      />,
    )

    expect(html).toContain('生成通道与规格')
    expect(html).toContain('720P · HappyWan 标准')
    expect(html).toContain('开启原生环境音')
    expect(html).toContain('1 段（省 7s）')
    expect(html).toContain('1 段 · 共 8 秒')
    expect(html).toContain('分段 P2 · 第 2 段 · 镜头 2')
    expect(html).toContain('连续运镜 · 上段末帧起拍')
    expect(html).not.toContain('估算费用')
    expect(html).not.toContain('每秒单价')
    expect(html).not.toContain('可能产生费用')
  })
})
