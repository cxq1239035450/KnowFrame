/**
 * @file 画布原地双审与轻量生成计划调度 Hook
 * @description 聚合三视图设定图、参考图、镜头引擎元数据与审核建议状态，为画布顶栏与第 3 列卡片提供原地提交双审、直接弹出轻量 ClipPlanModal 计费确认窗的能力；尚未审核或审核过期时先询问提交审核还是跳过审核查看计划，其余前置未满足时给出精准引导；素材拓展进行中或预检有错误时不允许送审。
 */
import type { RenderVideoRequest, VideoGeneration } from '@knowframe/shared'
import { useIsMutating } from '@tanstack/react-query'
import { App } from 'antd'
import { useState } from 'react'
import { useProductViews } from '../api/product-views.api'
import { useReferenceImages } from '../api/reference-images.api'
import { useVideoStudioMeta } from '../api/video-studio.api'
import { useProductionGate } from '../hooks/useProductionGate'
import { useReviewSubmission } from '../hooks/useReviewSubmission'
import { useReviewSuggestions } from '../hooks/useReviewSuggestions'
import type { SuggestionTracking } from '../review-suggestion-status'
import { buildCanvasProductionState } from './canvas-actions'
import { useCanvasDraftSave } from './useCanvasDraftSave'

export interface CanvasProductionController {
  tracking: SuggestionTracking
  planOpen: boolean
  planBody: RenderVideoRequest | undefined
  reviewSubmitting: boolean
  reviewBlockReason: string | undefined
  planBlockReason: string | undefined
  submitReview: () => void
  openClipPlan: () => void
  closeClipPlan: () => void
}

export function useCanvasProductionActions(
  generation: VideoGeneration,
): CanvasProductionController {
  const { message, modal } = App.useApp()
  const [planOpen, setPlanOpen] = useState(false)
  const meta = useVideoStudioMeta()
  const views = useProductViews(generation.id, generation.running)
  const refs = useReferenceImages(generation.id)
  const assetChanges = useIsMutating({ mutationKey: ['video-production-assets'] })
  const tracking = useReviewSuggestions(generation)
  const { reportError } = useCanvasDraftSave(generation)

  const state = buildCanvasProductionState({
    generation,
    clipEngine: meta.data?.clipEngine,
    views: views.data,
    viewsError: Boolean(views.error),
    refs: refs.data,
    refsError: Boolean(refs.error),
    assetChanges,
  })
  // 与 ReviewGateCard 使用相同的预检请求，共享查询缓存
  const gate = useProductionGate(generation, {
    attempt: generation.attempt,
    ...(generation.draftRevision !== undefined && { draftRevision: generation.draftRevision }),
  })
  const block = state.block ?? gate.reviewBlock

  const review = useReviewSubmission(
    generation,
    !block && !generation.running && !generation.scriptReview.running ? state.body : undefined,
    () => undefined,
    reportError,
  )
  const reviewing = review.pending || generation.scriptReview.running
  const canOpenPlan =
    !reviewing && !generation.running && !state.planBlockReason && Boolean(state.body)

  const submitReview = (): void => {
    if (reviewing) return
    if (block) {
      message.warning(block)
      return
    }
    void review.submit()
  }

  const openClipPlan = (): void => {
    if (!canOpenPlan) {
      message.warning(
        reviewing
          ? '正在进行生成前审核'
          : (block ?? state.planBlockReason ?? '当前暂无法查看生成计划'),
      )
      return
    }
    if (state.current) {
      setPlanOpen(true)
      return
    }
    // 计划本身只读，但先推荐原地送审；跳过审核的确认留到计划弹窗里提交时再做
    modal.confirm({
      title: generation.scriptReview.scorecard ? '草稿已更新，审核已过期' : '尚未完成生成前双审',
      content: '可以先在画布原地提交生成前双审，也可以跳过审核直接查看生成计划。',
      okText: '提交审核',
      cancelText: '跳过审核，查看生成计划',
      closable: false,
      maskClosable: false,
      keyboard: false,
      onOk: () => review.submit(),
      onCancel: () => setPlanOpen(true),
    })
  }

  return {
    tracking,
    planOpen: planOpen && canOpenPlan,
    planBody: state.body,
    reviewSubmitting: reviewing,
    reviewBlockReason: block,
    planBlockReason: state.planBlockReason,
    submitReview,
    openClipPlan,
    closeClipPlan: () => setPlanOpen(false),
  }
}
