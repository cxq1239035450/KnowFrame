/**
 * @file 视频分析状态展示与上传校验
 * @description 由视频分析任务推导状态标签、是否需要轮询、可用操作与进度提示，时间码（段落与镜头有小数秒时精确到 0.1 秒）与时长格式，以及上传前的格式与大小校验和 multipart 表单构造；纯函数。
 */
import {
  VIDEO_MAX_UPLOAD_BYTES,
  VIDEO_UPLOAD_MIME_TYPES,
  type VideoAnalysis,
  VideoAnalysisStatus,
} from '@knowframe/shared'
import { isBotReviewActive } from '@/components/scorecard'

export interface TagMeta {
  label: string
  color: string
}

type AnalysisState = Pick<VideoAnalysis, 'status' | 'running' | 'interrupted' | 'review'>

export const ANALYSIS_STATUS_META: Record<VideoAnalysisStatus, TagMeta> = {
  [VideoAnalysisStatus.PENDING]: { label: '排队中', color: 'processing' },
  [VideoAnalysisStatus.ANALYZING]: { label: '分析中', color: 'processing' },
  [VideoAnalysisStatus.ANALYZED]: { label: '已分析', color: 'success' },
  [VideoAnalysisStatus.FAILED]: { label: '失败', color: 'error' },
}

export function getAnalysisBadge(analysis: Omit<AnalysisState, 'review'>): TagMeta {
  if (analysis.interrupted && !analysis.running) return { label: '已中断', color: 'warning' }
  return ANALYSIS_STATUS_META[analysis.status]
}

function isAnalysisRunning(analysis: Omit<AnalysisState, 'review'>): boolean {
  if (analysis.running) return true
  if (analysis.interrupted) return false
  return (
    analysis.status === VideoAnalysisStatus.PENDING ||
    analysis.status === VideoAnalysisStatus.ANALYZING
  )
}

/** 分析或分析后的 bot 校验仍在进行，需要轮询 */
export function isAnalysisActive(analysis: AnalysisState): boolean {
  if (isAnalysisRunning(analysis) || analysis.review.running) return true
  return analysis.status === VideoAnalysisStatus.ANALYZED && isBotReviewActive(analysis.review)
}

/** 失败、中断或已完成且没有在执行时可以重新分析 */
export function canRerunAnalysis(analysis: Omit<AnalysisState, 'review'>): boolean {
  if (isAnalysisRunning(analysis)) return false
  return (
    analysis.interrupted ||
    analysis.status === VideoAnalysisStatus.FAILED ||
    analysis.status === VideoAnalysisStatus.ANALYZED
  )
}

/** 只有已有分析结果时才能重新校验 */
export function canRetryAnalysisReview(analysis: AnalysisState): boolean {
  return analysis.status === VideoAnalysisStatus.ANALYZED && !analysis.running
}

export function getAnalysisProgressText(analysis: Omit<AnalysisState, 'review'>): string | null {
  if (analysis.interrupted && !analysis.running) {
    return '分析已中断（例如服务重启），可以重新分析。'
  }
  if (!isAnalysisRunning(analysis)) return null
  return analysis.status === VideoAnalysisStatus.PENDING
    ? '排队等待 Agent 分析…'
    : 'Agent 正在分析视频，完成后由 bot 校验…'
}

/** 秒数格式化为 m:ss，不足一秒向下取整 */
export function formatTimecode(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const minutes = Math.floor(total / 60)
  const rest = total % 60
  return `${minutes}:${String(rest).padStart(2, '0')}`
}

/** 秒数格式化为 m:ss.s，四舍五入到 0.1 秒 */
export function formatTimecodeTenths(seconds: number): string {
  const tenths = Math.round(Math.max(0, seconds) * 10)
  const rest = (tenths % 600) / 10
  return `${Math.floor(tenths / 600)}:${rest.toFixed(1).padStart(4, '0')}`
}

/** 有小数秒时精确到 0.1 秒，短视频的段落与镜头常在 1 秒以内 */
export function formatSegmentRange(segment: { startSec: number; endSec: number }): string {
  const format =
    Number.isInteger(segment.startSec) && Number.isInteger(segment.endSec)
      ? formatTimecode
      : formatTimecodeTenths
  return `${format(segment.startSec)}–${format(segment.endSec)}`
}

export function formatDuration(seconds: number | null): string {
  return seconds === null ? '-' : formatTimecode(seconds)
}

export function analysisDisplayName(analysis: Pick<VideoAnalysis, 'id' | 'title'>): string {
  return analysis.title.trim() || `未命名视频 ${analysis.id.slice(0, 8)}`
}

export function validateAnalysisFile(file: { type: string; size: number }): string | null {
  if (!(VIDEO_UPLOAD_MIME_TYPES as readonly string[]).includes(file.type)) {
    return '只支持 MP4、MOV、WebM 视频'
  }
  if (file.size === 0) return '视频文件为空'
  if (file.size > VIDEO_MAX_UPLOAD_BYTES) {
    return `视频不能超过 ${VIDEO_MAX_UPLOAD_BYTES / 1024 / 1024} MB`
  }
  return null
}

export interface AnalysisUploadMeta {
  title?: string
  sourceUrl?: string
  note?: string
}

export function buildAnalysisFormData(
  file: Blob,
  fileName: string,
  meta: AnalysisUploadMeta,
): FormData {
  const form = new FormData()
  form.append('file', file, fileName)
  Object.entries(meta).forEach(([key, value]) => {
    const trimmed = value?.trim()
    if (trimmed) form.append(key, trimmed)
  })
  return form
}
