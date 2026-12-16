/**
 * @file 视频生成工作台
 * @description 串联资产、分镜、双审与镜头版本、简单合成。画布保留脚本与生成面板，剪辑和发布由独立页面处理。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { useState } from 'react'
import { useCanvasReferences } from './useCanvasReferences'
import { CanvasSurfaceContext } from './canvas-surface'
import { VideoReferenceModal } from './VideoReferenceModal'

import { useNavigate } from 'react-router'
import { VIDEO_CANVAS_PATH } from '@/app/navigation'
import { useVideoClips } from '../api/video-studio.api'
import { ClipPlanModal } from '../components/ClipPlanModal'

import {
  workflowTargetUrl,
  WorkflowNavigationContext,
  type WorkflowNavigate,
} from '../workflow-navigation'
import { canvasEditBlock } from './canvas-draft'
import { CanvasEditContext } from './canvas-edit'
import { useCanvasSelection } from './useCanvasSelection'
import { CanvasInspector } from './CanvasInspector'
import { CanvasPanelContext, panelViewForStep, type CanvasPanelTarget } from './canvas-panel'
import { CanvasPanel } from './CanvasPanel'
import { buildCanvasSegments } from './canvas-segments'
import { CanvasTimeline } from './CanvasTimeline'
import { CANVAS_INSPECTOR_OVERLAY_INSET } from './canvas-zoom'
import { CanvasZoom } from './CanvasZoom'

import { CanvasSettingsAlerts } from './CanvasSettingsAlerts'
import { NewScriptModal } from './NewScriptModal'
import { SegmentEditModal } from './SegmentEditModal'
import { useCanvasDraftSave } from './useCanvasDraftSave'
import { useCanvasProductionActions } from './useCanvasProductionActions'
import { useCanvasViewport } from './useCanvasViewport'
import { CanvasToolbar } from './CanvasToolbar'
import { CanvasStage } from './CanvasStage'
import './canvas.css'

export function CanvasWorkbench({
  generation,
}: {
  generation: VideoGeneration
}): React.JSX.Element {
  const navigate = useNavigate()
  const [panel, setPanel] = useState<CanvasPanelTarget>()
  const go: WorkflowNavigate = target => {
    if (target.generationId && target.generationId !== generation.id) {
      void navigate(`${VIDEO_CANVAS_PATH}?generation=${target.generationId}`)
      return
    }
    const view = panelViewForStep(target.step)
    if (view) setPanel({ view })
    else void navigate(workflowTargetUrl(target))
  }

  const segments = buildCanvasSegments(generation.shots, generation.clipSplitMode)
  const { data: clips = [] } = useVideoClips(generation.id, generation.running, generation.attempt)
  const [creating, setCreating] = useState(false)
  const [showMinimap, setShowMinimap] = useState(false)
  const references = useCanvasReferences(generation.id, segments)
  const production = useCanvasProductionActions(generation)
  const draftSave = useCanvasDraftSave(generation)
  const {
    edit,
    inspector,
    modalSegmentKey,
    setModalSegmentKey,
    activeSegment,
    currentSec,
    selectedClipIds,
    selectAt,
    selectSegment,
    onSelectClip,
    toggleCopilot,
  } = useCanvasSelection(generation, segments, clips, production)
  const viewport = useCanvasViewport(inspector.open ? CANVAS_INSPECTOR_OVERLAY_INSET : 0)
  const { scale, setScale, fit } = viewport

  return (
    <CanvasSurfaceContext.Provider value={references}>
      <CanvasPanelContext.Provider value={setPanel}>
        <CanvasEditContext.Provider value={edit}>
          <WorkflowNavigationContext.Provider value={go}>
            <div className="kf-canvas">
              <CanvasToolbar
                generation={generation}
                clips={clips}
                segments={segments}
                production={production}
                onCreate={() => setCreating(true)}
                copilotOpen={inspector.open && inspector.tab === 'copilot'}
                onToggleCopilot={toggleCopilot}
              />
              <CanvasSettingsAlerts generation={generation} />

              <div
                className={
                  'kf-canvas-main' + (inspector.open ? ' kf-canvas-main--inspector-open' : '')
                }
              >
                <CanvasStage
                  generation={generation}
                  viewport={viewport}
                  showMinimap={showMinimap}
                  segments={segments}
                  activeSegment={activeSegment}
                  currentSec={currentSec}
                  selectedClipIds={selectedClipIds}
                  onSelect={selectSegment}
                  selectAt={selectAt}
                  onSelectClip={onSelectClip}
                  hoveredAssetId={edit.hoveredAssetId}
                  revisionKey={[
                    generation.id,
                    generation.draftRevision,
                    clips.length,
                    inspector.open,
                  ].join('-')}
                />
                <CanvasInspector generation={generation} {...inspector} />
              </div>

              <CanvasTimeline
                tools={
                  <CanvasZoom
                    value={scale}
                    onChange={setScale}
                    onFit={fit}
                    minimapOpen={showMinimap}
                    onToggleMinimap={() => setShowMinimap(prev => !prev)}
                  />
                }
                segments={segments}
                clips={clips}
                durationSec={generation.durationSec}
                activeKey={activeSegment?.key}
                activeSec={currentSec}
                clipAudio={generation.clipAudio}
                editBlockedReason={canvasEditBlock(generation)}
                savingCaption={draftSave.saving}
                onSelect={selectSegment}
                onSaveCaption={(shotIndex, caption) =>
                  draftSave.save({ shots: [{ index: shotIndex, caption }] })
                }
              />

              {references.target && (
                <VideoReferenceModal
                  key={references.target.key}
                  segment={references.target}
                  segments={segments}
                  onChangeSegment={references.configure}
                  bindings={references.bindings}
                  onSave={references.save}
                  onClose={references.close}
                  onAsk={inspector.onAskCopilot}
                />
              )}
              <CanvasPanel
                generation={generation}
                target={panel}
                onChange={setPanel}
                onClose={() => setPanel(undefined)}
              />

              {modalSegmentKey && (
                <SegmentEditModal
                  generation={generation}
                  segmentKey={modalSegmentKey}
                  onSegmentChange={key => {
                    setModalSegmentKey(key)
                    selectSegment(key)
                  }}
                  onClose={() => setModalSegmentKey(undefined)}
                  onAskCopilot={inspector.onAskCopilot}
                />
              )}

              {production.planOpen && production.planBody && (
                <ClipPlanModal
                  generation={generation}
                  body={production.planBody}
                  outstanding={production.tracking.outstanding}
                  onClose={production.closeClipPlan}
                  onSubmitted={production.closeClipPlan}
                />
              )}

              <NewScriptModal
                open={creating}
                onClose={() => setCreating(false)}
                onCreated={created =>
                  void navigate(`${VIDEO_CANVAS_PATH}?generation=${created.id}`)
                }
              />
            </div>
          </WorkflowNavigationContext.Provider>
        </CanvasEditContext.Provider>
      </CanvasPanelContext.Provider>
    </CanvasSurfaceContext.Provider>
  )
}
