/**
 * @file 生成分段预览与确认回归测试
 * @description 离线校验分段范围、手动分界控件、首帧影响、重做范围与进度版本，不请求视频生成服务。
 */
import {
  type VideoClip,
  type VideoClipSplitMode,
  videoClipSegments,
  type VideoShot,
} from '@knowframe/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, it, expect, vi } from 'vitest'
import { coversShot, segmentAdvice } from '../clip-segments'
import { toShotDrafts } from '../shots'
import { ClipModeOptions } from './ClipModeOptions'
import { ClipPlanList } from './ClipPlanList'
import { ShotTable } from './ShotTable'
import { ClipProgressTable } from './ClipProgressTable'

const shots: VideoShot[] = [4, 8, 12].map((endSec, i) => ({
  startSec: 4 * i,
  endSec,
  visual: '展示同一个杯子',
  caption: '',
}))

function render(mode: VideoClipSplitMode, source = shots, hasFirstFrame = true): string {
  const segments = videoClipSegments(source, mode)
  return renderToStaticMarkup(
    <>
      <ClipModeOptions
        modes={{ splitMode: mode, guideMode: 'first_frame' }}
        disabled={false}
        hasFirstFrame={hasFirstFrame}
        onChange={vi.fn()}
        shots={source}
        segments={segments}
      />
      <ShotTable
        generationId="test"
        durationSec={12}
        references={[]}
        uploading={false}
        firstFrameOnly={hasFirstFrame}
        splitMode={mode}
        segments={segments}
        shots={toShotDrafts(source, 12)}
        disabled={false}
        onChange={vi.fn()}
      />
    </>,
  )
}
describe('生成方式与首帧范围', () => {
  it('三条四秒镜头合并成一段，只有后两镜可以手动另起', () => {
    const html = render('smart')
    expect(html).toContain('智能分组（推荐）')
    expect(html).toContain('3 个分镜 → 1 段素材')
    expect(html).toContain('0–12 秒')
    expect(html).toContain('镜头 1–3仅使用首帧图')
    expect(html.match(/仅用首帧图/g)).toHaveLength(3)
    expect(html).not.toContain('从镜头 1 另起一段')
    expect(html.match(/aria-label="从镜头 \d 另起一段"/g)).toHaveLength(2)
  })
  it('末帧引导固定分界并标记发送的图片类型', () => {
    const source = shots.map((s, i) => (i === 2 ? { ...s, entryGuide: 'tail' } : s))
    const html = render('smart', source)
    expect(html).toContain('仅用上段末帧')
    expect(html).toContain('衔接处固定分段')
    expect(html).toContain('后续各段按片段衔接设置执行')
  })
  it('手动另起后只提示第一段覆盖的两个镜头，后段恢复参考图', () => {
    const marked = shots.map((s, i) => (i === 2 ? { ...s, startNewGroup: true } : s))
    const html = render('smart', marked)
    expect(html).toContain('3 个分镜 → 2 段素材')
    expect(html).toContain('镜头 3 · 手动')
    expect(html).toContain('请检查手动分界和场景参考图')
    expect(html.match(/仅用首帧图/g)).toHaveLength(2)
    expect(html).toContain('后续各段仍使用设定图和参考图')
    const first = videoClipSegments(marked, 'smart')[0]!
    expect(marked.map((_, i) => coversShot(first, i))).toEqual([true, true, false])
  })
  it('逐镜头只提示首镜，整段提示全部镜头，未传首帧图时退回参考图', () => {
    const perShot = render('per_shot')
    expect(perShot).toContain('3 个分镜 → 3 段素材')
    expect(perShot).toContain('建议使用智能分组')
    expect(perShot.match(/仅用首帧图/g)).toHaveLength(1)
    const single = render('single')
    expect(single).toContain('整段仅使用首帧图')
    expect(single.match(/仅用首帧图/g)).toHaveLength(3)
    expect(single + perShot).not.toContain('从此镜头另起一段')
    const fallback = render('smart', shots, false)
    expect(fallback).not.toContain('仅用首帧图')
    expect(fallback).toContain('请在素材准备中上传首帧图')
  })
  it('单个过长镜头给出拆镜建议，过短素材提示裁剪', () => {
    const long = [{ shotIndex: 0, startSec: 0, endSec: 20 }]
    expect(segmentAdvice(long, 'smart')).toContain('不会自动拆开')
    expect(segmentAdvice([{ ...long[0]!, endSec: 1 }], 'smart')).toContain('裁剪')
    expect(segmentAdvice([{ ...long[0]!, shotIndex: -1 }], 'single')).toContain('便于局部重做')
  })
  it('服务端返回的重做覆盖整组，不给未决请求提供重试入口', () => {
    const html = renderToStaticMarkup(
      <ClipPlanList
        items={[
          { shotIndex: 0, shotEndIndex: 1, durationSec: 8, action: 'reuse', clipId: 'saved' },
          { shotIndex: 2, durationSec: 4, action: 'unknown', clipId: 'running' },
        ]}
        shots={shots}
        selected={[]}
        disabled={false}
        onToggle={vi.fn()}
      />,
    )
    expect(html).toContain('第 1 段 · 镜头 1–2')
    expect(html).toContain('0–8 秒 · 素材 8 秒')
    expect(html).toContain('重做整段')
    expect(html.match(/type="checkbox"/g)).toHaveLength(1)
    expect(html).toContain('结果待核对')
  })
})
it('进度区按当前镜头范围显示素材，旧分组只能从历史版本中查看', () => {
  const old: VideoClip = {
    id: 'old',
    generationId: 'test',
    durationSec: 4,
    status: 'succeeded',
    shotIndex: 0,
    createdAt: '2026-01-01T00:00:00Z',
    workflowVersion: 'v1',
    mediaUrl: '/old.mp4',
    audio: false,
    error: null,
  }
  const grouped = {
    ...old,
    id: 'current',
    shotEndIndex: 2,
    durationSec: 12,
    mediaUrl: '/current.mp4',
  }
  const segments = videoClipSegments(shots, 'smart')
  const html = renderToStaticMarkup(
    <ClipProgressTable clips={[old, grouped]} segments={segments} />,
  )
  expect(html).toContain('播放镜头 1–3')
  expect(html).not.toContain('aria-label="播放镜头 1"')
  expect(html).toContain('全部版本 (2)')
  expect(renderToStaticMarkup(<ClipProgressTable clips={[old]} segments={segments} />)).toContain(
    '以下为历史记录',
  )
})
