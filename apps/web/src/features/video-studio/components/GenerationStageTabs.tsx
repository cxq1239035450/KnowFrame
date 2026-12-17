/**
 * @file 镜头制作五步页签与控制栏
 * @description 渲染经典制作模式的五个阶段页签（确认素材、核对分镜、素材拓展、审核与优化、生成结果）及顶部阶段主操作栏、创作助手入口、草稿动作与生成前预检列表。
 */
import { RobotOutlined } from '@ant-design/icons'
import {
  BotReviewStatus,
  VideoClipGuideMode,
  VideoGenerationStage,
  VideoGenerationStatus,
  type VideoGeneration,
  type VideoStudioMeta,
} from '@knowframe/shared'
import { Button, Tabs } from 'antd'
import type { GenerationEditorModel } from '../hooks/useGenerationEditorModel'
import { reviewStaleReasons } from '../production-review'
import { PRODUCTION_STAGES } from '../production-stage'
import { showsProductSheet } from '../product-views'
import { supportsDraftHistory } from '../video-draft'
import { DraftActions } from './DraftActions'
import { MaterialNeedsPanel } from './MaterialNeedsPanel'
import { ProductionCheckList } from './ProductionCheckList'
import { ProductionControls } from './ProductionControls'
import { ProductionResults } from './ProductionResults'
import { ProductionStoryboard } from './ProductionStoryboard'
import { ProductViewsPanel } from './ProductViewsPanel'
import { ReferenceImagesPanel } from './ReferenceImagesPanel'
import { ReviewOptimizeStage } from './ReviewOptimizeStage'

interface Props {
  generation: VideoGeneration
  clipEngine: VideoStudioMeta['clipEngine']
  model: GenerationEditorModel
  hidden: boolean
  onOpenCopilot: () => void
  onOpenPreview: () => void
  onEdit: () => void
}

export function GenerationStageTabs({
  generation: g,
  clipEngine,
  model,
  hidden,
  onOpenCopilot,
  onOpenPreview,
  onEdit,
}: Props): React.JSX.Element {
  const {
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
  } = model
  const { modes } = draft.value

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
          onConvertedNeeds={convertNeedsToMaterials}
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
    <Tabs
      style={hidden ? { display: 'none' } : undefined}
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
            onPreview={onOpenPreview}
            onEdit={onEdit}
            extra={
              <>
                {stage !== 'results' && (
                  <Button icon={<RobotOutlined />} onClick={onOpenCopilot}>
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
  )
}
