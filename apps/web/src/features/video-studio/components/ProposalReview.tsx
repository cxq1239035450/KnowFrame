/**
 * @file 提案差异审阅
 * @description 分镜区的差异模式：按当前已保存的草稿预演提案，顶部是操作条，下面按镜头分组列出每项修改，可逐项勾选、为冲突项选择保留自己的修改或用提案覆盖；草稿在提案之后有更新时提示结构性修改已过期。审阅期间不能手动编辑分镜，应用、放弃与返回都通过操作条完成。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { Alert, Flex, Typography } from 'antd'
import { previewProposal } from '../draft-patch-view'
import type { DraftProposalActions, ProposalRef } from '../hooks/useDraftProposals'
import { ProposalDiffBar } from './ProposalDiffBar'
import { ShotDiffRow } from './ShotDiffRow'

interface Props {
  generation: VideoGeneration
  target: ProposalRef
  actions: DraftProposalActions
}

export function ProposalReview({ generation, target, actions }: Props): React.JSX.Element | null {
  const proposal = target.call.proposal
  if (!proposal) return null
  const preview = previewProposal(generation, proposal, {
    selected: actions.selected,
    overrides: actions.overrides,
  })
  const busy = actions.busyKey === `${target.messageId}:${target.call.id}`
  const applyBlocked =
    actions.blockedReason ??
    (preview.result.error
      ? `应用后的草稿不合法：${preview.result.error}`
      : preview.selectedCount === 0
        ? '请至少勾选一项修改'
        : undefined)
  return (
    <Flex vertical gap={12} aria-label="修改提案审阅">
      <ProposalDiffBar
        preview={preview}
        baseRevision={proposal.baseRevision}
        applyBlocked={applyBlocked}
        busy={busy}
        onClose={actions.close}
        onDismiss={() => void actions.dismiss(target)}
        onApply={() =>
          void actions.apply(target, { selected: actions.selected, overrides: actions.overrides })
        }
      />
      <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
        修改理由：{proposal.rationale}
      </Typography.Paragraph>
      {preview.staleCount > 0 && (
        <Alert
          type="info"
          showIcon
          title="草稿在提案之后有更新"
          description="插入、删除、移动镜头和调整时长的修改已过期，不能应用。可以先应用其余修改，再让助手基于最新草稿重新提出。"
        />
      )}
      {preview.result.error && preview.selectedCount > 0 && (
        <Alert
          type="error"
          showIcon
          title={`按当前勾选应用后草稿不合法：${preview.result.error}`}
        />
      )}
      {preview.groups.map(group => (
        <ShotDiffRow
          key={group.group}
          group={group}
          disabled={busy}
          onToggle={actions.toggle}
          onOverride={actions.override}
        />
      ))}
    </Flex>
  )
}
