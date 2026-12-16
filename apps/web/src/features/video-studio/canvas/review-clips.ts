/**
 * @file 画布审核与镜头列展示规则
 * @description 画布第三列使用的纯函数：由生成前审核状态推导关卡结论（分数、标题、色调、是否过期），按当前分镜与分段方式把镜头素材归到各段并列出版本，区分已就绪与待生成的段落并汇总秒数。只读展示，不决定生成授权，授权范围以服务端镜头计划为准。
 */
import {
  ScorecardVerdict,
  type VideoClip,
  VideoClipStatus,
  type VideoClipSegment,
  type VideoGeneration,
  videoClipSegments,
  BotReviewStatus,
} from '@knowframe/shared'
import { matchesRange, segmentSeconds } from '../clip-segments'

export type ReviewGateTone = 'success' | 'warning' | 'error' | 'processing' | 'default'

export interface ReviewGateView {
  score: number | null
  title: string
  tone: ReviewGateTone
  passed: boolean
  /** 审核完成后稿件又被修改，结论不再代表当前稿件 */
  stale: boolean
}

const VERDICT_VIEW: Record<ScorecardVerdict, { title: string; tone: ReviewGateTone }> = {
  [ScorecardVerdict.PASS]: { title: '已通过', tone: 'success' },
  [ScorecardVerdict.REVISE]: { title: '需修改', tone: 'warning' },
  [ScorecardVerdict.FAIL]: { title: '未通过', tone: 'error' },
}

export function reviewGateView(
  g: Pick<VideoGeneration, 'scriptReview' | 'productionReviewCurrent'>,
): ReviewGateView {
  const review = g.scriptReview
  const base = { score: null, passed: false, stale: false }
  // 未送审时，后端也会把空状态映射为 pending。running 才代表队列里有活跃任务。
  if (review.running)
    return {
      ...base,
      title: review.status === BotReviewStatus.PENDING ? '排队中' : '审核中',
      tone: 'processing',
    }
  if (review.status === BotReviewStatus.PENDING)
    return { ...base, title: '待提交', tone: 'default' }
  if (review.status === BotReviewStatus.RUNNING)
    return { ...base, title: '审核中断', tone: 'error' }
  if (review.status === BotReviewStatus.FAILED) return { ...base, title: '审核失败', tone: 'error' }
  const card = review.status === BotReviewStatus.COMPLETED ? review.scorecard : null
  if (!card) return { ...base, title: '尚未审核', tone: 'default' }
  const passed = card.verdict === ScorecardVerdict.PASS
  if (!g.productionReviewCurrent)
    return {
      score: card.score,
      title: '审核已过期',
      tone: 'default',
      passed,
      stale: true,
    }
  return { score: card.score, passed, stale: false, ...VERDICT_VIEW[card.verdict] }
}

export interface ClipSlot {
  /** 当前分段的顺序编号，从 1 开始 */
  order: number
  segment: VideoClipSegment
  seconds: number
  /** 已保存的素材版本，按创建时间从旧到新 */
  versions: VideoClip[]
  /** 该段最近一次提交（任意状态），用于展示待生成段的进度 */
  latest: VideoClip | undefined
}

export function clipSlots(
  g: Pick<VideoGeneration, 'shots' | 'clipSplitMode'>,
  clips: readonly VideoClip[],
): ClipSlot[] {
  return videoClipSegments(g.shots, g.clipSplitMode).map((segment, i) => {
    const matched = clips
      .filter(clip => matchesRange(clip, segment))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    return {
      order: i + 1,
      segment,
      seconds: segmentSeconds(segment),
      versions: matched.filter(clip => clip.status === VideoClipStatus.SUCCEEDED && clip.mediaUrl),
      latest: matched.at(-1),
    }
  })
}

export function isSlotReady(slot: ClipSlot): boolean {
  return slot.versions.length > 0
}

export interface ClipSlotSummary {
  total: number
  ready: number
  pending: ClipSlot[]
  pendingSeconds: number
}

export function summarizeClipSlots(slots: readonly ClipSlot[]): ClipSlotSummary {
  const pending = slots.filter(slot => !isSlotReady(slot))
  const pendingSeconds = pending.reduce((sum, slot) => sum + slot.seconds, 0)
  return {
    total: slots.length,
    ready: slots.length - pending.length,
    pending,
    pendingSeconds: Math.round(pendingSeconds * 10) / 10,
  }
}

/** 画布卡片标题使用 mm:ss，比秒数更接近剪辑时间轴的读法 */
export function formatTimecode(sec: number): string {
  const total = Math.max(0, Math.round(sec))
  const minutes = Math.floor(total / 60)
  return `${String(minutes).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

export function slotTitle(slot: Pick<ClipSlot, 'order' | 'segment'>): string {
  const { startSec, endSec } = slot.segment
  return `Clip P${slot.order}（${formatTimecode(startSec)}–${formatTimecode(endSec)}）`
}
