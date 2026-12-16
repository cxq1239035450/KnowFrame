/**
 * @file 提案应用结果提示
 * @description 应用创作助手提案后显示在工作区顶部：应用了几项、保存为哪个草稿版本、生成前审核已失效，并提供“撤销”（恢复到应用前的版本，同样作为新版本记录）。草稿再次变化或用户关闭后消失。
 */
import { Alert, Button } from 'antd'
import type { AppliedProposal } from '../hooks/useDraftProposals'

interface Props {
  applied: AppliedProposal
  undoing: boolean
  locked: boolean
  onUndo: () => void
  onClose: () => void
}

export function ProposalAppliedNotice({
  applied,
  undoing,
  locked,
  onUndo,
  onClose,
}: Props): React.JSX.Element {
  return (
    <Alert
      type="success"
      showIcon
      closable={{ onClose, 'aria-label': '关闭提示' }}
      title={`已应用提案中的 ${applied.applied}/${applied.total} 项修改，保存为草稿版本 ${applied.revision}`}
      description="生成前审核已失效，生成镜头前请重新审核。"
      action={
        <Button size="small" loading={undoing} disabled={locked} onClick={onUndo}>
          撤销
        </Button>
      }
    />
  )
}
