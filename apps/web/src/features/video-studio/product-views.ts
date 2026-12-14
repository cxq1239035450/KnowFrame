/**
 * @file 产品三视图设定图展示规则
 * @description 按创作模板决定是否展示三视图面板、三视图设定图（一张图包含正面、侧面、背面）的版本状态标签、最近生成失败的说明、可回选的历史版本、能否确认与不能确认的原因、是否需要轮询、本次生成的开始时间与已等待时长文案，以及人工上传图片的前端校验与请求体构造（参考图上传共用同一校验）。纯函数，便于单测。
 */
import {
  getVideoContentTemplate,
  type ProductViewItem,
  type ProductViewSet,
  ProductViewStatus,
  type VideoGeneration,
  VIDEO_IMAGE_MIME_TYPES,
  VIDEO_MAX_IMAGE_BYTES,
} from '@knowframe/shared'
import type { StatusBadge } from './generation-status'

/** 模板不需要三视图且仍处于跳过状态时，素材准备不展示三视图面板；已取消跳过或模板需要时照常展示 */
export function showsProductSheet(
  generation: Pick<VideoGeneration, 'contentTemplate'>,
  set: Pick<ProductViewSet, 'skipped'> | undefined,
): boolean {
  return getVideoContentTemplate(generation.contentTemplate).requiresProductSheet || !set?.skipped
}

export const PRODUCT_VIEW_STATUS_META: Record<ProductViewStatus, StatusBadge> = {
  [ProductViewStatus.PENDING]: { label: '排队中', color: 'processing' },
  [ProductViewStatus.RUNNING]: { label: '生成中', color: 'processing' },
  [ProductViewStatus.SUCCEEDED]: { label: '已生成', color: 'success' },
  [ProductViewStatus.FAILED]: { label: '失败', color: 'error' },
}

// 旧三视图任务会把通用只读工具的联网建议写入失败原因，不能将其用作图片生成指引。
const OLD_AGY_VIEW_ERROR =
  'agy 未返回结构化结果：空回复（agy 被拒绝的操作：Bash；只读模式下不能运行命令，应使用联网搜索与网页读取工具）'

export function productViewErrorMessage(error: string | null): string {
  const message = error?.trim()
  if (!message) return '没有收到可用图片，请重新生成或上传三视图。'
  return message === OLD_AGY_VIEW_ERROR
    ? 'agy 生成三视图时尝试执行终端命令，被拒绝后未找到成图。请重新生成或上传三视图。'
    : message
}

function isUnfinished(item: ProductViewItem): boolean {
  return item.status === ProductViewStatus.PENDING || item.status === ProductViewStatus.RUNNING
}

/** 最新的一个版本（可能还在排队或已失败），用于在当前图之上展示进度与失败原因 */
export function latestAttempt(set: ProductViewSet): ProductViewItem | null {
  return set.history[0] ?? null
}

/** 有图片、可以回选的版本，保持接口返回的时间倒序 */
export function selectableVersions(set: ProductViewSet): ProductViewItem[] {
  return set.history.filter(item => item.imageUrl)
}

export type ConfirmCheck = { ok: true } | { ok: false; reason: string }

export function checkConfirmable(set: ProductViewSet): ConfirmCheck {
  if (set.running) return { ok: false, reason: '设定图生成中，完成后再确认' }
  if (set.skipped) return { ok: false, reason: '当前已选择无需产品三视图' }
  if (!set.current?.imageUrl) return { ok: false, reason: '还没有可确认的设定图' }
  if (set.confirmed) return { ok: false, reason: '当前设定图已确认' }
  return { ok: true }
}

/** 生成任务排队或执行中，或刚写完脚本、服务端即将自动开始生成时需要轮询 */
export function shouldPollProductViews(
  set: ProductViewSet | undefined,
  generationRunning: boolean,
): boolean {
  if (generationRunning) return true
  if (!set) return false
  return set.running || set.history.some(isUnfinished)
}

/** 正在排队或生成的版本中最早的创建时间，作为本次生成的开始时间 */
export function runningSince(set: ProductViewSet | undefined): string | undefined {
  return set?.history
    .filter(isUnfinished)
    .map(item => item.createdAt)
    .sort()[0]
}

export function formatWaited(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  return minutes > 0 ? `${minutes} 分 ${seconds % 60} 秒` : `${seconds} 秒`
}

const MIME_TYPES: readonly string[] = VIDEO_IMAGE_MIME_TYPES

/** 上传前的快速校验；最终以服务端按文件签名识别的结果为准 */
export function validateViewImage(file: Pick<File, 'type' | 'size'>): string | null {
  if (!MIME_TYPES.includes(file.type)) return '图片只支持 PNG、JPEG、WebP'
  if (file.size > VIDEO_MAX_IMAGE_BYTES) {
    return `图片不能超过 ${VIDEO_MAX_IMAGE_BYTES / 1024 / 1024} MB`
  }
  return null
}

export function buildViewUploadForm(file: Blob): FormData {
  const form = new FormData()
  form.append('image', file)
  return form
}
