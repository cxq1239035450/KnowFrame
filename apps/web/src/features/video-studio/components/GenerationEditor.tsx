/**
 * @file 镜头制作工作区
 * @description 统一管理素材、分镜、素材拓展、审核与优化和镜头进度：第一步只确认必需的三视图、实拍素材与参考图（不需要三视图的创作模板不展示三视图面板）；核对分镜后进入可跳过的素材拓展，再送审；审核建议中的素材项可转回素材拓展，建议处理状态同时用于主按钮选择与生成确认。按当前草稿防抖做生成前预检并在操作栏下方列出问题，预检有错误或素材图生成中时不能送审；审核过期时列出服务端给出的原因。在同一任务内保留草稿，可随时保存草稿（不送审）并查看、恢复历史版本，也可打开创作助手询问本任务（发送前先保存未保存的修改），助手的修改提案在分镜区以差异模式审阅（审阅期间隐藏各步骤，不能手动编辑），应用后保存为新版本并可撤销；送审、生成都带草稿版本号，草稿被他处更新时提示冲突。送审前校验所需条件（含首帧起拍缺少首帧图），提交生成前必须核对只读计划（计划不要求审核，未审核或审核过期时在提交环节确认跳过审核）；脚本按旧的镜头设置编写时提示按新设置重写。
 */
import {
  BotReviewStatus,
  findVideoProductionGuardIssue,
  ScorecardVerdict,
  VideoClipGuideMode,
  VideoGenerationStatus,
  VideoGenerationStage,
  type VideoGeneration,
  type VideoStudioMeta,
} from '@knowframe/shared'
import { RobotOutlined } from '@ant-design/icons'
import { useIsMutating } from '@tanstack/react-query'
import { Button, Flex, Grid, Tabs } from 'antd'
import { useState } from 'react'
import { useDraftProposals } from '../hooks/useDraftProposals'
import { useDraftSave } from '../hooks/useDraftSave'
import { useReviewSubmission } from '../hooks/useReviewSubmission'
import { useProductViews } from '../api/product-views.api'
import { useReferenceImages } from '../api/reference-images.api'
import { useVideoClips } from '../api/video-studio.api'
import { useProductionDraft } from '../hooks/useProductionDraft'
import { useProductionGate } from '../hooks/useProductionGate'
import { useReviewSuggestions } from '../hooks/useReviewSuggestions'
import type { MaterialNeedRow } from '../material-needs'
import { toProductionCheckRequest } from '../production-checks'
import { matchesReviewedDraft, matchesSavedDraft, reviewStaleReasons } from '../production-review'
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
import { buildClipRenderFields, guideModeIssue } from '../video-clips'
import { supportsDraftHistory } from '../video-draft'
import { ClipPlanModal } from './ClipPlanModal'
import { DraftActions } from './DraftActions'
import { DraftCopilotDrawer } from './DraftCopilotDrawer'
import { MaterialNeedsPanel } from './MaterialNeedsPanel'
import { ProductionCheckList } from './ProductionCheckList'
import { ProductionResults } from './ProductionResults'
import { ProposalAppliedNotice } from './ProposalAppliedNotice'
import { ProposalReview } from './ProposalReview'
import { ProductionControls } from './ProductionControls'
import { ProductionStoryboard } from './ProductionStoryboard'
import { ProductViewsPanel } from './ProductViewsPanel'
import { ReferenceImagesPanel } from './ReferenceImagesPanel'
import { ReviewOptimizeStage } from './ReviewOptimizeStage'
import { ScriptSettingsAlert } from './ScriptSettingsAlert'

/** 与创作助手抽屉宽度一致 */
const COPILOT_WIDTH = 460

interface Props {
  generation: VideoGeneration
  clipEngine: VideoStudioMeta['clipEngine']
  /** 打开时直接进入的环节（生成工作台按入口指定），缺省按任务状态选择 */
  initialStage?: ProductionStage
  onEdit: () => void
}

export function GenerationEditor({
  generation: g,
  clipEngine,
  initialStage,
  onEdit,
}: Props): React.JSX.Element {
  const draft = useProductionDraft(g, clipEngine)
  const { script, shots, spec, modes, audio } = draft.value
  const [stage, move] = useState<ProductionStage>(
    () =>
      initialStage ??
      (draft.restored ? 'story' : initialProductionStage(g, g.scriptReview.running)),
  )
  const [preview, setPreview] = useState(false)
  const [copilotOpen, setCopilotOpen] = useState(false)
  const [incomingNeeds, setIncomingNeeds] = useState<{ id: number; rows: MaterialNeedRow[] }>()
  // 宽屏时助手与分镜并排；窄屏抽屉会挡住差异审阅，进入审阅时收起抽屉
  const sideBySide = Boolean(Grid.useBreakpoint().xl)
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
          <ReferenceImagesPanel
            generation={g}
            locked={locked}
            firstFrameMode={modes.guideMode === VideoClipGuideMode.FIRST_FRAME}
          />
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
      key: 'materials',
      label: '③ 素材拓展（可跳过）',
      // 提前挂载编辑区，审核建议转换出的草稿才能在切换过来时追加
      forceRender: true,
      children: (
        <MaterialNeedsPanel
          generation={g}
          locked={locked}
          draftModified={contentModified}
          incoming={incomingNeeds}
        />
      ),
    },
    {
      key: 'review',
      label: checking ? '④ 正在审核' : '④ 审核与优化',
      children: (
        <ReviewOptimizeStage
          generation={g}
          current={current}
          reviewing={review.pending}
          locked={locked}
          contentModified={contentModified}
          tracking={tracking}
          staleReasons={reviewStaleReasons(g, contentModified)}
          onReview={() => void review.submit()}
          reviewBlock={gate.reviewBlock}
          onConvertedNeeds={rows => {
            setIncomingNeeds(previous => ({ id: (previous?.id ?? 0) + 1, rows }))
            move('materials')
          }}
        />
      ),
    },
    {
      key: 'results',
      label: '⑤ 生成结果',
      children: <ProductionResults generation={g} clips={clips} onEdit={onEdit} />,
    },
  ]
  return (
    <Flex
      vertical
      gap={12}
      className="video-generation-editor"
      style={copilotOpen && sideBySide ? { marginInlineEnd: COPILOT_WIDTH } : undefined}
    >
      {proposals.lastApplied && (
        <ProposalAppliedNotice
          applied={proposals.lastApplied}
          undoing={proposals.undoing}
          locked={locked}
          onUndo={() => void proposals.undo()}
          onClose={proposals.clearApplied}
        />
      )}
      {proposals.reviewing && (
        <ProposalReview generation={g} target={proposals.reviewing} actions={proposals} />
      )}
      {refs.data && (
        <ScriptSettingsAlert
          generation={g}
          current={{
            clipAudio: audio,
            captionsEnabled: g.captionsEnabled,
            clipSplitMode: modes.splitMode,
            clipGuideMode: modes.guideMode,
            clipModel: spec.model,
            hasFirstFrame,
          }}
          defaultModel={clipEngine?.defaultModel}
          blockedReason={
            draft.modified ? '还有未保存的修改，请先保存草稿；重写按已保存的设置进行' : undefined
          }
        />
      )}
      <Tabs
        style={proposals.reviewing ? { display: 'none' } : undefined}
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
              reviewBlock={gate.reviewBlock}
              onReview={review.submit}
              onPreview={() => setPreview(true)}
              onEdit={onEdit}
              extra={
                <>
                  {stage !== 'results' && (
                    <Button icon={<RobotOutlined />} onClick={() => setCopilotOpen(true)}>
                      创作助手
                    </Button>
                  )}
                  {supportsDraftHistory(g) && stage !== 'assets' && stage !== 'results' && (
                    <DraftActions
                      generation={g}
                      actions={drafts}
                      modified={contentModified}
                      invalid={saveInvalid}
                      locked={locked}
                    />
                  )}
                </>
              }
            />
            {stage !== 'assets' && stage !== 'results' && (
              <ProductionCheckList issues={gate.issues} onShot={() => move('story')} />
            )}
          </>
        )}
      />
      <DraftCopilotDrawer
        generation={g}
        open={copilotOpen}
        onClose={() => setCopilotOpen(false)}
        modified={contentModified}
        saveBlockedReason={saveBlockedReason}
        onSave={drafts.save}
        proposals={{
          ...proposals,
          open: async ref => {
            const opened = await proposals.open(ref)
            if (opened && !sideBySide) setCopilotOpen(false)
            return opened
          },
        }}
      />
      {preview && body && !renderGuardIssue && !locked && (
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
