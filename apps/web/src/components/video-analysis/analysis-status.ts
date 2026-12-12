/**
 * @file 视频分析状态与结果展示工具
 * @description 由视频分析任务推导状态标签、是否需要轮询、可用操作与进度提示（按链接分析时区分下载阶段），时间码（段落与镜头有小数秒时精确到 0.1 秒）与时长格式、来源说明，以及补充维度按突出程度排序与配色；视频分析页与爆款内容详情共用，纯函数。
 */
import {
  ALL_VIDEO_ANALYSIS_ASPECTS,
  ASPECT_PROMINENCE_ORDER,
  AspectProminence,
  type VideoAnalysis,
  type VideoAnalysisAspectInsight,
  VIDEO_ANALYSIS_ORIGIN_LABELS,
  VideoAnalysisStatus,
} from '@knowframe/shared'
import { isBotReviewActive } from '@/components/scorecard'

export interface TagMeta {
  label: string
  color: string
}

type AnalysisState = Pick<VideoAnalysis, 'status' | 'running' | 'interrupted' | 'review'>
type RunState = Omit<AnalysisState, 'review'>

export const ANALYSIS_STATUS_META: Record<VideoAnalysisStatus, TagMeta> = {
  [VideoAnalysisStatus.PENDING]: { label: '排队中', color: 'processing' },
  [VideoAnalysisStatus.ANALYZING]: { label: '分析中', color: 'processing' },
  [VideoAnalysisStatus.ANALYZED]: { label: '已分析', color: 'success' },
  [VideoAnalysisStatus.FAILED]: { label: '失败', color: 'error' },
}

export function getAnalysisBadge(analysis: RunState): TagMeta {
  if (analysis.interrupted && !analysis.running) return { label: '已中断', color: 'warning' }
  return ANALYSIS_STATUS_META[analysis.status]
}

function isAnalysisRunning(analysis: RunState): boolean {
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
export function canRerunAnalysis(analysis: RunState): boolean {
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

/** mediaUrl 为 null 表示按链接分析的视频还没有下载完成 */
export function getAnalysisProgressText(
  analysis: RunState & { mediaUrl?: string | null },
): string | null {
  if (analysis.interrupted && !analysis.running) {
    return '分析已中断（例如服务重启），可以重新分析。'
  }
  if (!isAnalysisRunning(analysis)) return null
  const downloading = analysis.mediaUrl === null
  if (analysis.status === VideoAnalysisStatus.PENDING) {
    return downloading ? '排队等待下载视频并分析…' : '排队等待 Agent 分析…'
  }
  return downloading
    ? '正在下载视频，下载完成后由 Agent 分析…'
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

/** 如“爆款内容 · 32 张关键帧” */
export function formatAnalysisSource(
  analysis: Pick<VideoAnalysis, 'origin' | 'frameCount'>,
): string {
  const origin = VIDEO_ANALYSIS_ORIGIN_LABELS[analysis.origin]
  return analysis.frameCount === null ? origin : `${origin} · ${analysis.frameCount} 张关键帧`
}

export const PROMINENCE_COLORS: Record<AspectProminence, string> = {
  [AspectProminence.HIGH]: 'volcano',
  [AspectProminence.MEDIUM]: 'gold',
  [AspectProminence.LOW]: 'default',
}

/** 突出的维度排在前面，同一程度按维度的固定顺序 */
export function sortAspectInsights(
  insights: readonly VideoAnalysisAspectInsight[],
): VideoAnalysisAspectInsight[] {
  return [...insights].sort(
    (a, b) =>
      ASPECT_PROMINENCE_ORDER[a.prominence] - ASPECT_PROMINENCE_ORDER[b.prominence] ||
      ALL_VIDEO_ANALYSIS_ASPECTS.indexOf(a.aspect) - ALL_VIDEO_ANALYSIS_ASPECTS.indexOf(b.aspect),
  )
}
