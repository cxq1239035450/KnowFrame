/**
 * @file 视频分析状态展示与上传校验测试
 * @description 覆盖状态标签、轮询判断、可用操作、进度提示、时间码格式、上传校验与表单构造。
 */
import {
  type BotReview,
  VIDEO_MAX_UPLOAD_BYTES,
  type VideoAnalysis,
  VideoAnalysisStatus,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  analysisDisplayName,
  ANALYSIS_STATUS_META,
  buildAnalysisFormData,
  canRerunAnalysis,
  canRetryAnalysisReview,
  formatDuration,
  formatSegmentRange,
  formatTimecode,
  getAnalysisBadge,
  getAnalysisProgressText,
  isAnalysisActive,
  validateAnalysisFile,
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

describe('上传', () => {
  it('校验格式与大小', () => {
    expect(validateAnalysisFile({ type: 'video/mp4', size: 10 })).toBeNull()
    expect(validateAnalysisFile({ type: 'image/png', size: 10 })).toContain('只支持')
    expect(validateAnalysisFile({ type: 'video/webm', size: 0 })).toBe('视频文件为空')
    expect(validateAnalysisFile({ type: 'video/mp4', size: VIDEO_MAX_UPLOAD_BYTES + 1 })).toBe(
      '视频不能超过 100 MB',
    )
  })

  it('空字段不发送', () => {
    const form = buildAnalysisFormData(new Blob(['x']), 'ref.mp4', {
      title: ' 竞品 ',
      sourceUrl: '',
      note: '重点看开头',
    })
    expect((form.get('file') as File).name).toBe('ref.mp4')
    expect(form.get('title')).toBe('竞品')
    expect(form.has('sourceUrl')).toBe(false)
    expect(form.get('note')).toBe('重点看开头')
  })
})
