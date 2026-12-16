/**
 * @file 画布时间轴状态计算测试
 * @description 覆盖分段就绪、生成中、待生成以及整段与分组素材隔离的判定和待生成秒数汇总。
 */
import { VideoClipStatus, type VideoClip } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import type { CanvasSegment } from './canvas-segments'
import { pendingSeconds, segmentClipState } from './canvas-timeline'

const segment = (key: string, indexes: number[], startSec: number, endSec: number): CanvasSegment =>
  ({
    key,
    label: key,
    startSec,
    endSec,
    entryGuide: undefined,
    shots: indexes.map(index => ({ index })),
  }) as unknown as CanvasSegment

const clip = (shotIndex: number, status: VideoClipStatus, shotEndIndex?: number): VideoClip => ({
  id: `00000000-0000-4000-8000-00000000000${shotIndex + 2}`,
  generationId: '00000000-0000-4000-8000-000000000001',
  shotIndex,
  shotEndIndex,
  status,
  workflowVersion: 'v1',
  durationSec: 5,
  audio: true,
  error: null,
  mediaUrl: '/clip.mp4',
  createdAt: '2026-01-01T00:00:00.000Z',
})

describe('segmentClipState', () => {
  const p1 = segment('P1', [0, 1], 0, 10)
  const p2 = segment('P2', [2, 3], 10, 20)

  it('合并多镜的成功素材覆盖段内全部镜头时为就绪', () => {
    expect(segmentClipState(p1, [clip(0, VideoClipStatus.SUCCEEDED, 1)])).toBe('ready')
  })

  it('只覆盖部分镜头时不算就绪，队列中的素材显示为生成中', () => {
    expect(segmentClipState(p1, [clip(0, VideoClipStatus.SUCCEEDED)])).toBe('pending')
    expect(segmentClipState(p2, [clip(2, VideoClipStatus.RUNNING, 3)])).toBe('running')
  })

  it('切换分段后不能把旧的整片、逐镜或无文件的历史结果当作可合成版本', () => {
    const whole = clip(-1, VideoClipStatus.SUCCEEDED)
    expect(segmentClipState(p2, [whole])).toBe('pending')
    expect(segmentClipState(segment('seg--1', [0, 1], 0, 10), [whole])).toBe('ready')
    expect(
      segmentClipState(p1, [
        clip(0, VideoClipStatus.SUCCEEDED),
        clip(1, VideoClipStatus.SUCCEEDED),
      ]),
    ).toBe('pending')
    expect(
      segmentClipState(p1, [{ ...clip(0, VideoClipStatus.SUCCEEDED, 1), mediaUrl: null }]),
    ).toBe('pending')
  })

  it('待生成秒数只统计没有素材的分段', () => {
    expect(pendingSeconds([p1, p2], [clip(0, VideoClipStatus.SUCCEEDED, 1)])).toBe(10)
    expect(pendingSeconds([p1, p2], [])).toBe(20)
  })
})
