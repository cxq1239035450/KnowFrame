/**
 * @file 视频分析状态与结果展示工具测试
 * @description 覆盖状态标签、轮询判断、可用操作、进度提示（含下载阶段）、时间码格式、来源说明与补充维度排序。
 */
import {
  type BotReview,
  type VideoAnalysis,
  type VideoAnalysisAspectInsight,
  VideoAnalysisStatus,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  analysisDisplayName,
  ANALYSIS_STATUS_META,
  canRerunAnalysis,
  canRetryAnalysisReview,
  formatAnalysisSource,
  formatDuration,
  formatSegmentRange,
  formatTimecode,
  getAnalysisBadge,
  getAnalysisProgressText,
  isAnalysisActive,
  sortAspectInsights,
} from './analysis-status'

const DONE: BotReview = {
  status: 'completed',
  scorecard: null,
  error: null,
  running: false,
  updatedAt: null,
}

type State = Pick<VideoAnalysis, 'status' | 'running' | 'interrupted' | 'review'>
const make = (patch: Partial<State>): State => ({
  status: 'analyzed',
  running: false,
  interrupted: false,
  review: DONE,
  ...patch,
})

describe('状态标签', () => {
  it('每个状态都有标签，中断优先', () => {
    Object.values(VideoAnalysisStatus).forEach(s =>
      expect(ANALYSIS_STATUS_META[s].label).toBeTruthy(),
    )
    expect(getAnalysisBadge(make({ status: 'analyzing', interrupted: true })).label).toBe('已中断')
    expect(getAnalysisBadge(make({ status: 'analyzing', running: true })).label).toBe('分析中')
  })
})

describe('isAnalysisActive', () => {
  it('分析中或校验中需要轮询', () => {
    expect(isAnalysisActive(make({ status: 'pending' }))).toBe(true)
    expect(isAnalysisActive(make({ status: 'analyzing', running: true }))).toBe(true)
    expect(isAnalysisActive(make({ review: { ...DONE, status: 'pending' } }))).toBe(true)
    expect(isAnalysisActive(make({ review: { ...DONE, running: true } }))).toBe(true)
  })

  it('完成、失败或中断后停止轮询', () => {
    expect(isAnalysisActive(make({}))).toBe(false)
    expect(
      isAnalysisActive(make({ status: 'failed', review: { ...DONE, status: 'pending' } })),
    ).toBe(false)
    expect(isAnalysisActive(make({ status: 'analyzing', interrupted: true }))).toBe(false)
  })
})

describe('可用操作与提示', () => {
  it('执行中不能重新分析', () => {
    expect(canRerunAnalysis(make({ status: 'analyzing', running: true }))).toBe(false)
    expect(canRerunAnalysis(make({ status: 'failed' }))).toBe(true)
    expect(canRerunAnalysis(make({ status: 'analyzing', interrupted: true }))).toBe(true)
  })

  it('只有已分析的任务可以重新校验', () => {
    expect(canRetryAnalysisReview(make({}))).toBe(true)
    expect(canRetryAnalysisReview(make({ status: 'failed' }))).toBe(false)
  })

  it('按状态给出进度提示', () => {
    expect(getAnalysisProgressText(make({ status: 'pending' }))).toContain('排队')
    expect(getAnalysisProgressText(make({ status: 'analyzing', running: true }))).toContain(
      '正在分析',
    )
    expect(getAnalysisProgressText(make({ status: 'analyzing', interrupted: true }))).toContain(
      '中断',
    )
    expect(getAnalysisProgressText(make({}))).toBeNull()
  })

  it('按链接分析的视频下载完成前提示下载', () => {
    expect(getAnalysisProgressText({ ...make({ status: 'pending' }), mediaUrl: null })).toContain(
      '下载',
    )
    expect(
      getAnalysisProgressText({ ...make({ status: 'analyzing', running: true }), mediaUrl: null }),
    ).toContain('正在下载视频')
    expect(
      getAnalysisProgressText({ ...make({ status: 'analyzing', running: true }), mediaUrl: '/m' }),
    ).toContain('正在分析')
  })
})

describe('时间格式', () => {
  it('格式化为 m:ss', () => {
    expect(formatTimecode(0)).toBe('0:00')
    expect(formatTimecode(3.9)).toBe('0:03')
    expect(formatTimecode(75)).toBe('1:15')
    expect(formatSegmentRange({ startSec: 0, endSec: 12 })).toBe('0:00–0:12')
    expect(formatSegmentRange({ startSec: 0, endSec: 1.3 })).toBe('0:00.0–0:01.3')
    expect(formatSegmentRange({ startSec: 59.96, endSec: 75.5 })).toBe('1:00.0–1:15.5')
    expect(formatDuration(null)).toBe('-')
  })

  it('没有标题时用 id 前缀', () => {
    expect(analysisDisplayName({ id: 'abcd1234-0000', title: ' ' })).toBe('未命名视频 abcd1234')
  })
})

describe('来源与补充维度', () => {
  it('来源附带关键帧数', () => {
    expect(formatAnalysisSource({ origin: 'social', frameCount: 24 })).toBe(
      '爆款内容 · 24 张关键帧',
    )
    expect(formatAnalysisSource({ origin: 'upload', frameCount: null })).toBe('上传')
  })

  it('突出的维度排在前面，同一程度按固定顺序', () => {
    const insight = (
      aspect: VideoAnalysisAspectInsight['aspect'],
      prominence: VideoAnalysisAspectInsight['prominence'],
    ): VideoAnalysisAspectInsight => ({ aspect, prominence, summary: 's', points: [] })
    expect(
      sortAspectInsights([
        insight('audiovisual', 'low'),
        insight('virality', 'high'),
        insight('performer', 'medium'),
        insight('pacing', 'high'),
      ]).map(item => item.aspect),
    ).toEqual(['pacing', 'virality', 'performer', 'audiovisual'])
  })
})
