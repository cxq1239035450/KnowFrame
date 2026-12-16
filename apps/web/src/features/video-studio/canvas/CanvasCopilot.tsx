/**
 * @file 工作台创作助手
 * @description 在工作台内打开本任务的创作助手（可带预填问题），助手的修改提案在弹窗中按差异审阅、勾选并应用，应用后在画布顶部提示并可撤销。工作台不持有未保存的分镜修改（弹窗编辑都即时保存），所以提案总是基于已保存的草稿；任务执行或审核中不能应用。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { Modal } from 'antd'
import { DraftCopilotDrawer, type CopilotSeed } from '../components/DraftCopilotDrawer'
import { ProposalAppliedNotice } from '../components/ProposalAppliedNotice'
import { ProposalReview } from '../components/ProposalReview'
import { useDraftProposals } from '../hooks/useDraftProposals'
import { canvasEditBlock } from './canvas-draft'
import { useCanvasDraftSave } from './useCanvasDraftSave'

const noop = (): void => undefined
const DRAFT = { reset: noop, follow: noop }

interface Props {
  generation: VideoGeneration
  open: boolean
  seed?: CopilotSeed
  onClose: () => void
}

export function CanvasCopilot({ generation: g, open, seed, onClose }: Props): React.JSX.Element {
  const { reportError } = useCanvasDraftSave(g)
  const blocked = canvasEditBlock(g)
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
      <DraftCopilotDrawer
        generation={g}
        open={open}
        seed={seed}
        onClose={onClose}
        modified={false}
        saveBlockedReason={blocked}
        onSave={() => Promise.resolve(true)}
        proposals={proposals}
      />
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
