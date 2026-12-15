/**
 * @file 镜头制作工作区
 * @description 统一管理素材、分镜、审核与优化和镜头进度：第一步只确认必需的三视图、实拍素材与参考图（不需要三视图的创作模板不展示三视图面板）；素材拓展与按建议优化都在“审核与优化”环节循环进行，建议处理状态同时用于主按钮选择与生成确认。在同一任务内保留草稿，送审前校验所需条件，提交生成前必须核对只读计划。
 */
import {
  BotReviewStatus,
  findVideoProductionGuardIssue,
  ScorecardVerdict,
  VideoGenerationStatus,
  VideoGenerationStage,
  type VideoGeneration,
  type VideoStudioMeta,
} from '@knowframe/shared'
import { useIsMutating } from '@tanstack/react-query'
import { Flex, Tabs } from 'antd'
import { useState } from 'react'
import { useReviewSubmission } from '../hooks/useReviewSubmission'
import { useProductViews } from '../api/product-views.api'
import { useReferenceImages } from '../api/reference-images.api'
import { useVideoClips } from '../api/video-studio.api'
import { useProductionDraft } from '../hooks/useProductionDraft'
import { useReviewSuggestions } from '../hooks/useReviewSuggestions'
import { matchesReviewedDraft, matchesSavedDraft } from '../production-review'
import {
  initialProductionStage,
  productionBlock,
  PRODUCTION_STAGES,
  type ProductionStage,
} from '../production-stage'
import { showsProductSheet } from '../product-views'
import { canUseFirstFrameMode } from '../reference-images'
import { resourceIssue } from '../shot-resources'
import { buildRenderRequest } from '../shots'
import { buildClipRenderFields } from '../video-clips'
import { ClipPlanModal } from './ClipPlanModal'
import { ProductionResults } from './ProductionResults'
import { ProductionControls } from './ProductionControls'
import { ProductionStoryboard } from './ProductionStoryboard'
import { ProductViewsPanel } from './ProductViewsPanel'
import { ReferenceImagesPanel } from './ReferenceImagesPanel'
import { ReviewOptimizeStage } from './ReviewOptimizeStage'

interface Props {
  generation: VideoGeneration
  clipEngine: VideoStudioMeta['clipEngine']
  onEdit: () => void
}

export function GenerationEditor({ generation: g, clipEngine, onEdit }: Props): React.JSX.Element {
  const draft = useProductionDraft(g, clipEngine)
  const { script, shots, spec, modes, audio } = draft.value
  const [stage, move] = useState<ProductionStage>(() =>
    draft.restored ? 'story' : initialProductionStage(g, g.scriptReview.running),
  )
  const [preview, setPreview] = useState(false)
  const views = useProductViews(g.id, g.running)
  const refs = useReferenceImages(g.id)
  const clips = useVideoClips(g.id, g.running, g.attempt)
  const assetChanges = useIsMutating({ mutationKey: ['video-production-assets'] })
  const tracking = useReviewSuggestions(g)
  const passed =
    g.scriptReview.status === BotReviewStatus.COMPLETED &&
    g.scriptReview.scorecard?.verdict === ScorecardVerdict.PASS
  const hasFirstFrame = canUseFirstFrameMode(refs.data)
  const fields = buildClipRenderFields({ regenerateClipIds: [], spec, modes, audio, hasFirstFrame })
  const result = buildRenderRequest(script, shots, g.durationSec)
  const body = result.ok ? { ...result.value, ...fields, attempt: g.attempt } : undefined
  const invalid = !result.ok
    ? result.error
    : !script.script.trim()
      ? '请填写脚本后再审核。'
      : refs.data
        ? resourceIssue(shots, refs.data.references)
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
  const canEdit = !!(g.edit || g.renderId || clips.data?.some(clip => clip.mediaUrl)) && !g.running
  const review = useReviewSubmission(
    g,
    !block && !g.running && !g.scriptReview.running ? body : undefined,
    () => {
      draft.discard()
      move('review')
    },
  )
  const checking = g.scriptReview.running || review.pending
  const locked = g.running || checking || assetChanges > 0
  const status = !draft.modified
    ? undefined
    : !contentModified
      ? '画质或模型调整已暂存，生成视频时直接生效。'
      : draft.restored
        ? '已恢复本标签页的分镜草稿。'
        : draft.persisted
          ? '修改已暂存在本标签页。'
          : '当前浏览器无法暂存，离开前请送审保存。'
  const items = [
    {
      key: 'assets',
      label: confirmed ? '① 素材已确认' : '① 确认素材',
      children: (
        <div className="video-sheet-grid" id="production-assets">
          {showsProductSheet(g, views.data) && (
            <ProductViewsPanel
              generation={g}
              query={views}
              locked={locked}
              onConfirmed={() => move('story')}
            />
          )}
          <ReferenceImagesPanel generation={g} locked={locked} />
        </div>
      ),
    },
    {
      key: 'story',
      label: '② 核对分镜',
      children: (
        <ProductionStoryboard
          key={draft.resetKey}
          value={draft.value}
          generation={g}
          references={refs.data?.references ?? []}
          uploading={assetChanges > 0}
          changed={draft.modified}
          disabled={locked}
          available={!!clipEngine}
          hasFirstFrame={hasFirstFrame}
          hasProductSheet={!sheetSkipped}
          onChange={draft.change}
          onReset={draft.reset}
        />
      ),
    },
    {
      key: 'review',
      label: checking ? '③ 正在审核' : '③ 审核与优化',
      children: (
        <ReviewOptimizeStage
          generation={g}
          current={current}
          reviewing={review.pending}
          locked={locked}
          contentModified={contentModified}
          tracking={tracking}
          onReview={review.submit}
        />
      ),
    },
    {
      key: 'results',
      label: '④ 生成结果',
      children: <ProductionResults generation={g} clips={clips} onEdit={onEdit} />,
    },
  ]
  return (
    <Flex vertical gap={12} className="video-generation-editor">
      <Tabs
        size="large"
        activeKey={stage}
        onChange={key => move(PRODUCTION_STAGES.find(s => s === key) ?? 'assets')}
        items={items}
        renderTabBar={(props, DefaultTabBar) => (
          <>
            <DefaultTabBar {...props} />
            <ProductionControls
              stage={stage}
              move={move}
              block={block}
              current={current}
              locked={locked}
              checking={checking}
              composing={g.running && g.status === VideoGenerationStatus.COMPOSING}
              reviewFailed={g.scriptReview.status === BotReviewStatus.FAILED}
              generating={g.running && g.status === VideoGenerationStatus.RENDERING}
              recover={
                g.failedStage === VideoGenerationStage.VIDEO ||
                (g.interrupted && g.status === VideoGenerationStatus.RENDERING)
              }
              canEdit={canEdit}
              available={!!clipEngine}
              status={status}
              modified={draft.modified}
              renderGuardIssue={renderGuardIssue}
              reviewed={Boolean(g.scriptReview.scorecard)}
              passed={passed}
              pendingSuggestions={tracking.outstanding.pending.length}
              onReview={review.submit}
              onPreview={() => setPreview(true)}
              onEdit={onEdit}
            />
          </>
        )}
      />
      {preview && body && current && !renderGuardIssue && !locked && (
        <ClipPlanModal
          generation={g}
          body={body}
          outstanding={tracking.outstanding}
          onClose={() => setPreview(false)}
          onSubmitted={() => {
            draft.discard()
            setPreview(false)
            move('results')
          }}
        />
      )}
    </Flex>
  )
}
