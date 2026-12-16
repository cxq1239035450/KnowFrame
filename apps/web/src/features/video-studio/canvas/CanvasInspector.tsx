/**
 * @file 画布悬浮上下文检视器
 * @description 将「节点属性」与「创作助手」合二为一悬浮在无限画布上方（不挤压画布视口宽度、不改变画布缩放比例）：配有独立无障碍手柄按钮（单击一键切换左右悬浮侧、方向键 15px 微调、按住可自由拖动），同时统一承载创作助手提案的差异审阅弹窗与撤销横幅。
 */
import { CloseOutlined, ControlOutlined, HolderOutlined, RobotOutlined } from '@ant-design/icons'
import type { VideoGeneration } from '@knowframe/shared'
import { Button, Flex, Modal, Segmented, Tag, Tooltip } from 'antd'
import { useRef, useState } from 'react'
import type { CopilotSeed } from '../components/DraftCopilotDrawer'
import { ProposalAppliedNotice } from '../components/ProposalAppliedNotice'
import { ProposalReview } from '../components/ProposalReview'
import { useDraftProposals } from '../hooks/useDraftProposals'
import { canvasEditBlock } from './canvas-draft'
import { InspectorCopilotTab } from './InspectorCopilotTab'
import { InspectorNodeTab, type InspectorTarget } from './InspectorNodeTab'
import { useCanvasDraftSave } from './useCanvasDraftSave'

export type InspectorTabKey = 'node' | 'copilot'

const noop = (): void => undefined
const DRAFT = { reset: noop, follow: noop }
const HEADER_CONTROLS = 'button:not(.kf-canvas-inspector__grip), .ant-segmented, .ant-tag'
const DRAG_THRESHOLD_PX = 4
const KEYBOARD_STEP_PX = 15

interface DragBounds {
  pointerId: number
  startX: number
  startY: number
  originX: number
  originY: number
  minX: number
  maxX: number
  minY: number
  maxY: number
  moved: boolean
}

interface Props {
  generation: VideoGeneration
  open: boolean
  tab: InspectorTabKey
  target: InspectorTarget
  seed?: CopilotSeed
  onTabChange: (tab: InspectorTabKey) => void
  onSelectSegment: (key: string) => void
  onAskCopilot: (seed: string) => void
  onExpandSegmentModal?: (key: string) => void
  onClose: () => void
}

export function CanvasInspector({
  generation: g,
  open,
  tab,
  target,
  seed,
  onTabChange,
  onSelectSegment,
  onAskCopilot,
  onExpandSegmentModal,
  onClose,
}: Props): React.JSX.Element {
  const { reportError } = useCanvasDraftSave(g)
  const blocked = canvasEditBlock(g)
  const [side, setSide] = useState<'right' | 'left'>('right')
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [liveAnnouncement, setLiveAnnouncement] = useState('')
  const dragRef = useRef<DragBounds | null>(null)
  const suppressGripClick = useRef(false)
  const asideRef = useRef<HTMLElement>(null)

  const proposals = useDraftProposals({
    generation: g,
    modified: false,
    blockedReason: blocked,
    onSave: () => Promise.resolve(true),
    draft: DRAFT,
    reportError,
  })

  const measureBounds = (currentOffset: { x: number; y: number }): Omit<
    DragBounds,
    'pointerId' | 'startX' | 'startY' | 'originX' | 'originY' | 'moved'
  > | null => {
    const panel = asideRef.current
    const host = panel?.parentElement
    if (!panel || !host) return null
    const panelRect = panel.getBoundingClientRect()
    const hostRect = host.getBoundingClientRect()
    const margin = 8
    return {
      minX: currentOffset.x - Math.max(0, panelRect.left - hostRect.left - margin),
      maxX: currentOffset.x + Math.max(0, hostRect.right - margin - panelRect.right),
      minY: currentOffset.y - Math.max(0, panelRect.top - hostRect.top - margin),
      maxY: currentOffset.y + Math.max(0, hostRect.bottom - margin - panelRect.bottom),
    }
  }

  const onHeaderPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    const targetEl = event.target as HTMLElement | null
    if (targetEl?.closest(HEADER_CONTROLS)) return
    const bounds = measureBounds(offset)
    if (!bounds) return
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: offset.x,
      originY: offset.y,
      moved: false,
      ...bounds,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onHeaderPointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return
      drag.moved = true
      suppressGripClick.current = true
      setDragging(true)
    }
    setOffset({
      x: Math.round(Math.min(drag.maxX, Math.max(drag.minX, drag.originX + dx))),
      y: Math.round(Math.min(drag.maxY, Math.max(drag.minY, drag.originY + dy))),
    })
  }

  const clearDrag = (): void => {
    if (dragRef.current?.moved) setLiveAnnouncement('检视器悬浮位置已更新')
    dragRef.current = null
    setDragging(false)
  }

  const flipSide = (): void => {
    if (suppressGripClick.current) {
      suppressGripClick.current = false
      return
    }
    const nextSide = side === 'right' ? 'left' : 'right'
    setSide(nextSide)
    setOffset({ x: 0, y: 0 })
    setLiveAnnouncement(nextSide === 'left' ? '检视器已停靠到左侧' : '检视器已停靠到右侧')
  }

  const onGripKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>): void => {
    const deltas: Record<string, [number, number]> = {
      ArrowLeft: [-KEYBOARD_STEP_PX, 0],
      ArrowRight: [KEYBOARD_STEP_PX, 0],
      ArrowUp: [0, -KEYBOARD_STEP_PX],
      ArrowDown: [0, KEYBOARD_STEP_PX],
    }
    const delta = deltas[event.key]
    if (!delta) return
    event.preventDefault()
    const bounds = measureBounds(offset)
    if (!bounds) return
    setOffset({
      x: Math.round(Math.min(bounds.maxX, Math.max(bounds.minX, offset.x + delta[0]))),
      y: Math.round(Math.min(bounds.maxY, Math.max(bounds.minY, offset.y + delta[1]))),
    })
    setLiveAnnouncement('检视器位置已微调')
  }

  return (
    <>
      <div className="kf-sr-only" aria-live="polite">
        {liveAnnouncement}
      </div>
      {proposals.lastApplied && (
        <div className="kf-canvas-notice">
          <ProposalAppliedNotice
            applied={proposals.lastApplied}
            undoing={proposals.undoing}
            locked={Boolean(blocked)}
            onUndo={() => void proposals.undo()}
            onClose={proposals.clearApplied}
          />
        </div>
      )}
      {open && (
        <aside
          ref={asideRef}
          aria-label="节点属性与创作助手"
          data-side={side}
          className={
            'kf-canvas-inspector' +
            (side === 'left' ? ' kf-canvas-inspector--left' : '') +
            (dragging ? ' kf-canvas-inspector--dragging' : '')
          }
          style={
            offset.x !== 0 || offset.y !== 0
              ? { transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }
              : undefined
          }
        >
          <div
            className="kf-canvas-inspector__head"
            onPointerDown={onHeaderPointerDown}
            onPointerMove={onHeaderPointerMove}
            onLostPointerCapture={clearDrag}
            onDoubleClick={event => {
              const targetEl = event.target as HTMLElement | null
              if (targetEl?.closest(HEADER_CONTROLS)) return
              setOffset({ x: 0, y: 0 })
            }}
          >
            <Flex align="center" gap={4}>
              <Tooltip title="点击切换左右侧悬浮，按住拖动或用方向键微调位置">
                <button
                  type="button"
                  className="kf-canvas-inspector__grip"
                  aria-label="悬浮面板位置手柄：点击切换左右侧，方向键移动位置"
                  onClick={flipSide}
                  onKeyDown={onGripKeyDown}
                >
                  <HolderOutlined />
                </button>
              </Tooltip>
              <Segmented<InspectorTabKey>
                size="small"
                value={tab}
                onChange={onTabChange}
                options={[
                  {
                    value: 'node',
                    label: (
                      <Flex align="center" gap={4}>
                        <ControlOutlined />
                        <span>节点属性</span>
                      </Flex>
                    ),
                  },
                  {
                    value: 'copilot',
                    label: (
                      <Flex align="center" gap={4}>
                        <RobotOutlined />
                        <span>创作助手</span>
                      </Flex>
                    ),
                  },
                ]}
              />
            </Flex>
            <Flex align="center" gap={6}>
              {g.draftRevision !== undefined && (
                <Tag variant="filled" style={{ marginInlineEnd: 0 }}>
                  v{g.draftRevision}
                </Tag>
              )}
              <Tooltip title="关闭悬浮面板">
                <Button
                  type="text"
                  size="small"
                  icon={<CloseOutlined />}
                  aria-label="关闭悬浮检视器"
                  onClick={onClose}
                />
              </Tooltip>
            </Flex>
          </div>
          <div className="kf-canvas-inspector__body">
            {tab === 'node' ? (
              <InspectorNodeTab
                key={`${g.id}-${g.draftRevision ?? 0}`}
                generation={g}
                target={target}
                onSelectSegment={onSelectSegment}
                onAskCopilot={onAskCopilot}
                onExpandSegmentModal={onExpandSegmentModal}
              />
            ) : (
              <InspectorCopilotTab
                generation={g}
                active={open && tab === 'copilot'}
                seed={seed}
                proposals={proposals}
              />
            )}
          </div>
        </aside>
      )}
      <Modal
        open={Boolean(proposals.reviewing)}
        title="审阅创作助手的修改提案"
        width={960}
        footer={null}
        onCancel={proposals.close}
        destroyOnHidden
      >
        {proposals.reviewing && (
          <ProposalReview generation={g} target={proposals.reviewing} actions={proposals} />
        )}
      </Modal>
    </>
  )
}
