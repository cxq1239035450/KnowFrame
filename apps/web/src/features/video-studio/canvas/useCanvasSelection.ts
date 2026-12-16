/**
 * @file 视频工作台选择与检视器状态
 * @description 联动分镜、时间轴、助手与预览，保存本次选择的可用镜头版本，分组或素材变更时回到有效版本。
 */
import { initialEdit, repairSelection, sourceSlots } from '../video-edit'
import type { CopilotSeed } from '../components/DraftCopilotDrawer'
import type { InspectorTarget } from './InspectorNodeTab'
import { type CanvasEditActions, type DraggedReferencePayload } from './canvas-edit'
import { useState, type ComponentProps } from 'react'
import type { VideoGeneration, VideoClip } from '@knowframe/shared'
import type { CanvasInspector, InspectorTabKey } from './CanvasInspector'
import type { CanvasSegment } from './canvas-segments'
import type { CanvasProductionController } from './useCanvasProductionActions'
interface CanvasSelection {
  edit: CanvasEditActions
  inspector: Omit<ComponentProps<typeof CanvasInspector>, 'generation'>
  modalSegmentKey?: string
  setModalSegmentKey: (key?: string) => void
  activeSegment?: CanvasSegment
  currentSec?: number
  selectedClipIds: string[]
  selectAt: (second: number) => void
  selectSegment: (key: string, second?: number) => void
  onSelectClip: (index: number, id: string) => void
  toggleCopilot: () => void
}
export function useCanvasSelection(
  generation: VideoGeneration,
  segments: CanvasSegment[],
  clips: VideoClip[],
  production: CanvasProductionController,
): CanvasSelection {
  const [active, setActive] = useState<string | undefined>(segments[0]?.key)
  const [previewSec, setPreviewSec] = useState<number>()
  const [inspectorOpen, setInspectorOpen] = useState(false)
  const [inspectorTab, setInspectorTab] = useState<InspectorTabKey>('node')
  const [inspectorTarget, setInspectorTarget] = useState<InspectorTarget>(() =>
    segments[0] ? { kind: 'segment', segmentKey: segments[0].key } : { kind: 'script' },
  )
  const [copilotSeed, setCopilotSeed] = useState<CopilotSeed>()
  const [modalSegmentKey, setModalSegmentKey] = useState<string>()
  const [hoveredAssetId, setHoveredAssetId] = useState<string>()
  const [draggingAsset, setDraggingAsset] = useState<DraggedReferencePayload>()
  const [selection, setSelection] = useState<Record<string, string>>({})
  const slots = sourceSlots(generation, clips)
  const defaults = initialEdit(generation, slots).clipIds
  const selectedClipIds = repairSelection(
    slots,
    slots.map((slot, i) => {
      const choice = selection[segments[i]?.key ?? '']
      return slot.versions.some(v => v.id === choice) ? (choice ?? '') : (defaults[i] ?? '')
    }),
  )
  function selectAt(sec: number): void {
    const segment = segments.find(s => s.startSec <= sec && sec < s.endSec)
    if (segment) selectSegment(segment.key, sec)
  }
  function selectSegment(key: string, sec?: number): void {
    const segment = segments.find(s => s.key === key)
    if (!segment) return
    setActive(segment.key)
    setPreviewSec(sec)
    if (inspectorOpen && inspectorTab === 'node')
      setInspectorTarget({ kind: 'segment', segmentKey: segment.key })
  }

  const askCopilot = (seed?: string): void => {
    setInspectorOpen(true)
    setInspectorTab('copilot')
    if (seed) setCopilotSeed(prev => ({ text: seed, id: (prev?.id ?? 0) + 1 }))
  }

  const edit: CanvasEditActions = {
    editScript: () => {
      setInspectorTarget({ kind: 'script' })
      setInspectorTab('node')
      setInspectorOpen(true)
    },
    editSegment: (key, focusShotIndex) => {
      setActive(key)
      const seg = segments.find(item => item.key === key)
      const shot =
        focusShotIndex !== undefined
          ? seg?.shots.find(item => item.index === focusShotIndex)
          : undefined
      setPreviewSec(shot?.startSec ?? seg?.startSec)
      setInspectorTarget({ kind: 'segment', segmentKey: key, focusShotIndex })
      setInspectorTab('node')
      setInspectorOpen(true)
    },
    openSegmentModal: key => setModalSegmentKey(key),
    askCopilot,
    hoveredAssetId,
    setHoveredAssetId,
    draggingAsset,
    setDraggingAsset,
    reviewTracking: production.tracking,
    submitReview: production.submitReview,
    reviewSubmitting: production.reviewSubmitting,
    reviewBlockReason: production.reviewBlockReason,
    openClipPlan: production.openClipPlan,
    planBlockReason: production.planBlockReason,
  }

  const activeSegment = segments.find(segment => segment.key === active) ?? segments[0]
  const currentSec =
    activeSegment &&
    previewSec !== undefined &&
    previewSec >= activeSegment.startSec &&
    previewSec < activeSegment.endSec
      ? previewSec
      : activeSegment?.startSec

  return {
    edit,
    inspector: {
      open: inspectorOpen,
      tab: inspectorTab,
      target: inspectorTarget,
      seed: copilotSeed,
      onTabChange: setInspectorTab,
      onSelectSegment: selectSegment,
      onAskCopilot: askCopilot,
      onExpandSegmentModal: setModalSegmentKey,
      onClose: () => setInspectorOpen(false),
    },
    modalSegmentKey,
    setModalSegmentKey,
    activeSegment,
    currentSec,
    selectedClipIds,
    selectAt,
    selectSegment,
    onSelectClip: (index, id) => {
      const segment = segments[index]
      if (!segment) return
      setSelection(prev => ({ ...prev, [segment.key]: id }))
      selectAt(segment.startSec)
    },
    toggleCopilot: () => {
      if (inspectorOpen && inspectorTab === 'copilot') setInspectorOpen(false)
      else askCopilot()
    },
  }
}
