/**
 * @file 画布悬浮上下文检视器
 * @description 将「节点属性」与「创作助手」合二为一悬浮在无限画布上方（不挤压画布视口宽度、不改变画布缩放比例）：拖拽与停靠交互委托 useFloatingInspector，同时统一承载创作助手提案的差异审阅弹窗与撤销横幅。
 */
import { CloseOutlined, ControlOutlined, HolderOutlined, RobotOutlined } from '@ant-design/icons'
import type { VideoGeneration } from '@knowframe/shared'
import { Button, Flex, Modal, Segmented, Tag, Tooltip } from 'antd'
import { useRef } from 'react'
import type { CopilotSeed } from '../components/DraftCopilotDrawer'
import { ProposalAppliedNotice } from '../components/ProposalAppliedNotice'
import { ProposalReview } from '../components/ProposalReview'
import { useDraftProposals } from '../hooks/useDraftProposals'
import { canvasEditBlock } from './canvas-draft'
import { InspectorCopilotTab } from './InspectorCopilotTab'
import { InspectorNodeTab, type InspectorTarget } from './InspectorNodeTab'
import { useCanvasDraftSave } from './useCanvasDraftSave'
import { useFloatingInspector } from './useFloatingInspector'

export type InspectorTabKey = 'node' | 'copilot'

const noop = (): void => undefined
const DRAFT = { reset: noop, follow: noop }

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
  const asideRef = useRef<HTMLElement>(null)
  const {
    side,
    offset,
    dragging,
    liveAnnouncement,
    onHeaderPointerDown,
    onHeaderPointerMove,
    clearDrag,
    onHeaderDoubleClick,
    flipSide,
    onGripKeyDown,
  } = useFloatingInspector(asideRef)

  const proposals = useDraftProposals({
    generation: g,
    modified: false,
    blockedReason: blocked,
    onSave: () => Promise.resolve(true),
    draft: DRAFT,
    reportError,
  })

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
            onDoubleClick={onHeaderDoubleClick}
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
