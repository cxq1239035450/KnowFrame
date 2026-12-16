/**
 * @file 提案差异操作条
 * @description 分镜差异模式顶部的操作条：提案的修改项数、已选数、冲突与过期数，以及“返回分镜 / 放弃提案 / 应用所选”。不能应用时（任务执行中、没有勾选项、应用结果不合法）禁用应用按钮并说明原因。
 */
import { Button, Flex, Tag, Tooltip, Typography, theme } from 'antd'
import type { ProposalPreview } from '../draft-patch-view'

interface Props {
  preview: ProposalPreview
  baseRevision: number
  applyBlocked: string | undefined
  busy: boolean
  onClose: () => void
  onDismiss: () => void
  onApply: () => void
}

export function ProposalDiffBar({
  preview,
  baseRevision,
  applyBlocked,
  busy,
  onClose,
  onDismiss,
  onApply,
}: Props): React.JSX.Element {
  const { token } = theme.useToken()
  return (
    <Flex
      align="center"
      justify="space-between"
      gap={8}
      wrap
      role="toolbar"
      aria-label="提案审阅"
      style={{
        padding: '8px 12px',
        borderRadius: token.borderRadiusLG,
        background: token.colorPrimaryBg,
        border: `1px solid ${token.colorPrimaryBorder}`,
        position: 'sticky',
        top: 0,
        zIndex: 2,
      }}
    >
      <Flex align="center" gap={8} wrap>
        <Typography.Text strong>正在查看修改提案</Typography.Text>
        <Typography.Text type="secondary">
          基于草稿版本 {baseRevision} · {preview.total} 项修改 · 已选 {preview.selectedCount} 项
        </Typography.Text>
        {preview.conflictCount > 0 && <Tag color="warning">{preview.conflictCount} 项冲突</Tag>}
        {preview.staleCount > 0 && <Tag>{preview.staleCount} 项已过期</Tag>}
        {preview.invalidCount > 0 && <Tag color="error">{preview.invalidCount} 项不能应用</Tag>}
      </Flex>
      <Flex gap={8} wrap>
        <Button onClick={onClose}>返回分镜</Button>
        <Button danger disabled={busy} onClick={onDismiss}>
          放弃提案
        </Button>
        <Tooltip title={applyBlocked}>
          <Button type="primary" loading={busy} disabled={Boolean(applyBlocked)} onClick={onApply}>
            应用所选（{preview.selectedCount}）
          </Button>
        </Tooltip>
      </Flex>
    </Flex>
  )
}
