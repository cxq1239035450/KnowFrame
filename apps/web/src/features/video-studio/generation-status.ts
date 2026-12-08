/**
 * @file 生成任务状态展示
 * @description 由生成任务推导状态标签、可用操作、进度与失败提示文案，以及是否需要轮询（执行中或脚本 bot 校验未结束）；纯函数，供脚本面板与生成记录共用。
 */
import {
  type VideoGeneration,
  VideoGenerationStage,
  VideoGenerationStatus,
  type VideoStudioMeta,
} from '@knowframe/shared'
import { isBotReviewActive } from '@/components/scorecard'

export interface StatusBadge {
  label: string
  color: string
}

type GenerationState = Pick<VideoGeneration, 'status' | 'running' | 'interrupted'>

export const GENERATION_STATUS_META: Record<VideoGenerationStatus, StatusBadge> = {
  [VideoGenerationStatus.PENDING]: { label: '排队中', color: 'processing' },
  [VideoGenerationStatus.SCRIPTING]: { label: '生成脚本中', color: 'processing' },
  [VideoGenerationStatus.SCRIPTED]: { label: '脚本已生成', color: 'blue' },
  [VideoGenerationStatus.RENDERING]: { label: '生成视频中', color: 'processing' },
  [VideoGenerationStatus.RENDERED]: { label: '视频已生成', color: 'success' },
  [VideoGenerationStatus.FAILED]: { label: '失败', color: 'error' },
}

/** agy CLI 在 Windows 上的已知偶发错误，与素材无关，重试即可 */
const TRANSIENT_SCRIPT_ERROR =
  /empty conversation id|initialized by another opener|antigravity-cli#1844/

export function getGenerationBadge(generation: GenerationState): StatusBadge {
  if (generation.interrupted && !generation.running) return { label: '已中断', color: 'warning' }
  return GENERATION_STATUS_META[generation.status]
}

export function hasGeneratedScript(
  generation: Pick<VideoGeneration, 'script' | 'videoPrompt'>,
): boolean {
  return Boolean(generation.script && generation.videoPrompt)
}

/** 有脚本且 bot 校验在排队或执行中，需要继续轮询生成任务 */
export function isScriptReviewActive(
  generation: Pick<VideoGeneration, 'script' | 'videoPrompt' | 'scriptReview'>,
): boolean {
  return hasGeneratedScript(generation) && isBotReviewActive(generation.scriptReview)
}

/** 生成任务需要轮询：脚本或渲染执行中，或脚本的 bot 校验尚未结束 */
export function shouldPollGeneration(generation: VideoGeneration): boolean {
  return generation.running || isScriptReviewActive(generation)
}

export interface GenerationActions {
  /** 是否展示操作区（有脚本，或脚本失败 / 中断后可以重试） */
  visible: boolean
  /** 有脚本时才能编辑和渲染 */
  editable: boolean
  disabled: boolean
  rescriptLabel: string
  renderLabel: string
}

export function getGenerationActions(generation: VideoGeneration): GenerationActions {
  const editable = hasGeneratedScript(generation)
  const scriptFailed =
    generation.status === VideoGenerationStatus.FAILED &&
    generation.failedStage === VideoGenerationStage.SCRIPT
  return {
    visible: editable || scriptFailed || generation.interrupted,
    editable,
    disabled: generation.running,
    rescriptLabel: editable ? '重新生成脚本' : '重试生成脚本',
    renderLabel: generation.renderId ? '重新生成视频' : '生成视频',
  }
}

export function resolveEngineLabel(
  engineId: string | null,
  engine: VideoStudioMeta['scriptEngine'] | undefined,
): string | undefined {
  if (!engineId) return engine?.label
  return engine && engine.id === engineId ? engine.label : engineId
}

export function getProgressText(
  generation: VideoGeneration,
  meta: VideoStudioMeta | undefined,
  waitedSec: number,
): string | null {
  const rendering = generation.status === VideoGenerationStatus.RENDERING
  if (generation.running) {
    if (rendering) {
      const engine = resolveEngineLabel(generation.renderEngine, meta?.renderEngine)
      return `正在${engine ? `用 ${engine} ` : ''}生成视频，已等待 ${waitedSec} 秒…`
    }
    const engine = resolveEngineLabel(generation.scriptEngine, meta?.scriptEngine)
    return `正在${engine ? `调用 ${engine} ` : ''}生成脚本与提示词，已等待 ${waitedSec} 秒…`
  }
  if (generation.interrupted) {
    return `任务已中断，可重新提交：上次的${rendering ? '视频生成' : '脚本生成'}没有完成（例如服务重启）。`
  }
  return null
}

export function getFailureText(generation: VideoGeneration): string | null {
  if (
    generation.status !== VideoGenerationStatus.FAILED ||
    !generation.error ||
    generation.running
  ) {
    return null
  }
  const stage =
    generation.failedStage === VideoGenerationStage.VIDEO ? '视频生成失败：' : '脚本生成失败：'
  const hint = TRANSIENT_SCRIPT_ERROR.test(generation.error)
    ? '（这是 agy CLI 在 Windows 上的已知偶发问题，与素材无关；稍等片刻后点“重试生成脚本”即可。）'
    : ''
  return `${stage}${generation.error}${hint}`
}

/** 素材摘要：文案 / 图片来源与文案前 60 字 */
export function describeGenerationSource(
  generation: Pick<VideoGeneration, 'inputText' | 'imageUrl'>,
): string {
  const sources = [generation.inputText ? '文案' : null, generation.imageUrl ? '图片' : null]
    .filter(Boolean)
    .join(' + ')
  if (!generation.inputText) return `素材：${sources || '无'}`
  const text = generation.inputText
  const snippet = text.length > 60 ? `${text.slice(0, 60)}…` : text
  return `素材：${sources} · “${snippet}”`
}
