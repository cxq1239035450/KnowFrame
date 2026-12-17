/**
 * @file 镜头制作工作区视图模型 Hook
 * @description 聚合经典分步制作页的草稿编辑状态、三视图与参考图查询、送审前置门禁、草稿保存与历史恢复、审核建议追踪以及创作助手差异提案控制器。
 */
import {
  BotReviewStatus,
  findVideoProductionGuardIssue,
  ScorecardVerdict,
  type VideoGeneration,
  type VideoStudioMeta,
} from '@knowframe/shared'
import { useIsMutating } from '@tanstack/react-query'
import { useState } from 'react'
import { useProductViews } from '../api/product-views.api'
import { useReferenceImages } from '../api/reference-images.api'
import { useVideoClips } from '../api/video-studio.api'
import type { MaterialNeedRow } from '../material-needs'
import { toProductionCheckRequest } from '../production-checks'
import { matchesReviewedDraft, matchesSavedDraft } from '../production-review'
import { initialProductionStage, productionBlock, type ProductionStage } from '../production-stage'
import { canUseFirstFrameMode } from '../reference-images'
import { resourceIssue } from '../shot-resources'
import { buildRenderRequest } from '../shots'
import { buildClipRenderFields, guideModeIssue } from '../video-clips'
import { supportsDraftHistory } from '../video-draft'
import { useDraftProposals } from './useDraftProposals'
import { useDraftSave } from './useDraftSave'
import { useProductionDraft } from './useProductionDraft'
import { useProductionGate } from './useProductionGate'
import { useReviewSubmission } from './useReviewSubmission'
import { useReviewSuggestions } from './useReviewSuggestions'

export interface UseGenerationEditorOptions {
  generation: VideoGeneration
  clipEngine: VideoStudioMeta['clipEngine']
  initialStage?: ProductionStage
}

export function useGenerationEditorModel({
  generation: g,
  clipEngine,
  initialStage,
}: UseGenerationEditorOptions) {
  const draft = useProductionDraft(g, clipEngine)
  const { script, shots, spec, modes, audio } = draft.value
  const [stage, move] = useState<ProductionStage>(
    () =>
      initialStage ??
      (draft.restored ? 'story' : initialProductionStage(g, g.scriptReview.running)),
  )
  const [incomingNeeds, setIncomingNeeds] = useState<{ id: number; rows: MaterialNeedRow[] }>()

  const views = useProductViews(g.id, g.running)
  const refs = useReferenceImages(g.id)
  const clips = useVideoClips(g.id, g.running, g.attempt)
  const assetChanges = useIsMutating({ mutationKey: ['video-production-assets'] })
  const tracking = useReviewSuggestions(g)

  const passed =
    g.scriptReview.status === BotReviewStatus.COMPLETED &&
    g.scriptReview.scorecard?.verdict === ScorecardVerdict.PASS
  const hasFirstFrame = canUseFirstFrameMode(refs.data)
  const fields = buildClipRenderFields({ regenerateClipIds: [], spec, modes, audio })
  const result = buildRenderRequest(script, shots, g.durationSec)
  const body = result.ok
    ? {
        ...result.value,
        ...fields,
        attempt: g.attempt,
        ...(g.draftRevision !== undefined && { draftRevision: g.draftRevision }),
      }
    : undefined

  const invalid = !result.ok
    ? result.error
    : !script.script.trim()
      ? '请填写脚本后再审核。'
      : refs.data
        ? (guideModeIssue(modes.guideMode, hasFirstFrame) ??
          resourceIssue(shots, refs.data.references))
        : undefined

  const confirmed = Boolean(g.productViewsConfirmed && views.data?.confirmed && !views.data.running)
  const sheetSkipped = Boolean(views.data?.skipped)
  const block = productionBlock({
    assetsPending: !views.data || !refs.data || assetChanges > 0,
    assetsError: !!views.error || !!refs.error,
    sheetRunning: !!views.data?.running,
    sheetAvailable: !!views.data?.current?.imageUrl,
    sheetSkipped,
    confirmed,
    invalid,
  })
  const current = !block && !!body && matchesReviewedDraft(g, body)
  const renderGuardIssue = findVideoProductionGuardIssue({
    script: body?.script ?? g.script,
    publishCopy: g.publishCopy,
    shots: body?.shots ?? g.shots,
  })
  const contentModified = Boolean(body ? !matchesSavedDraft(g, body) : draft.modified)
  const gate = useProductionGate(g, body && toProductionCheckRequest(body))
  const canEdit = !!(g.edit || g.renderId || clips.data?.some(clip => clip.mediaUrl)) && !g.running
  const drafts = useDraftSave(g, body, draft)
  const review = useReviewSubmission(
    g,
    !block && !g.running && !g.scriptReview.running ? body : undefined,
    () => {
      draft.discard()
      move('review')
    },
    drafts.reportError,
  )
  const checking = g.scriptReview.running || review.pending
  const locked = g.running || checking || assetChanges > 0 || drafts.saving || drafts.restoring
  const status = !draft.modified
    ? undefined
    : !contentModified
      ? '画质或模型调整已暂存，生成视频时直接生效。'
      : draft.restored
        ? '已恢复本标签页的分镜草稿。'
        : draft.persisted
          ? '修改已暂存在本标签页，可保存草稿或送审。'
          : '当前浏览器无法暂存，离开前请保存草稿或送审。'

  const saveInvalid = !result.ok
    ? result.error
    : !script.script.trim()
      ? '请填写脚本后再保存。'
      : undefined
  const saveBlockedReason = !supportsDraftHistory(g)
    ? '这个任务不支持保存草稿'
    : locked
      ? '任务执行或审核中，暂不能保存'
      : saveInvalid

  const proposals = useDraftProposals({
    generation: g,
    modified: contentModified,
    blockedReason: saveBlockedReason,
    onSave: drafts.save,
    draft,
    reportError: drafts.reportError,
  })

  const convertNeedsToMaterials = (rows: MaterialNeedRow[]): void => {
    setIncomingNeeds(previous => ({ id: (previous?.id ?? 0) + 1, rows }))
    move('materials')
  }

  return {
    draft,
    stage,
    move,
    incomingNeeds,
    convertNeedsToMaterials,
    views,
    refs,
    clips,
    assetChanges,
    tracking,
    passed,
    hasFirstFrame,
    sheetSkipped,
    confirmed,
    body,
    block,
    current,
    renderGuardIssue,
    contentModified,
    gate,
    canEdit,
    drafts,
    review,
    checking,
    locked,
    status,
    saveInvalid,
    saveBlockedReason,
    proposals,
  }
}

export type GenerationEditorModel = ReturnType<typeof useGenerationEditorModel>
