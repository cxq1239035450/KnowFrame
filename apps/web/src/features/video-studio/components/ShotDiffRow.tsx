/**
 * @file 提案差异分组
 * @description 分镜差异模式中的一组修改（同一镜头、脚本、时间轴或生成设置）：每项一个复选框，原值删除线、新值高亮对照；冲突项说明用户之后的修改并提供“保留我的 / 用提案覆盖”，过期与不能应用的项不可勾选并显示原因。
 */
import { DraftPatchOpOutcome } from '@knowframe/shared'
import { Button, Card, Checkbox, Flex, Tag, Typography, theme } from 'antd'
import type { ProposalChange, ProposalGroupView, ProposalItemView } from '../draft-patch-view'

interface Props {
  group: ProposalGroupView
  disabled: boolean
  onToggle: (opId: string, checked: boolean) => void
  onOverride: (opId: string, useProposal: boolean) => void
}

const OUTCOME_TAGS: Partial<Record<DraftPatchOpOutcome, { label: string; color: string }>> = {
  [DraftPatchOpOutcome.CONFLICT]: { label: '冲突', color: 'warning' },
  [DraftPatchOpOutcome.STALE]: { label: '已过期', color: 'default' },
  [DraftPatchOpOutcome.INVALID]: { label: '不能应用', color: 'error' },
}

function ChangeLine({ change }: { change: ProposalChange }): React.JSX.Element {
  const { token } = theme.useToken()
  return (
    <Flex gap={6} wrap align="baseline">
      <Typography.Text type="secondary" style={{ fontSize: 12, flexShrink: 0 }}>
        {change.label}
      </Typography.Text>
      {change.before !== null && (
        <Typography.Text
          delete={change.after !== null || change.label === '删除镜头'}
          style={{ background: token.colorErrorBg, paddingInline: 4, wordBreak: 'break-word' }}
        >
          {change.before || '（空）'}
        </Typography.Text>
      )}
      {change.after !== null && (
        <Typography.Text
          style={{ background: token.colorSuccessBg, paddingInline: 4, wordBreak: 'break-word' }}
        >
          {change.after || '（空）'}
        </Typography.Text>
      )}
    </Flex>
  )
}

function DiffItem({
  item,
  disabled,
  onToggle,
  onOverride,
}: Omit<Props, 'group'> & { item: ProposalItemView }): React.JSX.Element {
  const { token } = theme.useToken()
  const tag = item.conflict
    ? OUTCOME_TAGS[DraftPatchOpOutcome.CONFLICT]
    : OUTCOME_TAGS[item.outcome]
  const overridden = item.conflict && item.outcome === DraftPatchOpOutcome.APPLIED
  return (
    <Flex
      gap={8}
      align="flex-start"
      style={{
        padding: 8,
        borderRadius: token.borderRadius,
        border: `1px dashed ${item.conflict ? token.colorWarningBorder : token.colorBorder}`,
        background: item.conflict ? token.colorWarningBg : undefined,
      }}
    >
      <Checkbox
        checked={item.checked}
        disabled={disabled || !item.selectable}
        aria-label={`应用：${item.title}`}
        onChange={event => onToggle(item.id, event.target.checked)}
      />
      <Flex vertical gap={4} style={{ minWidth: 0, flex: 1 }}>
        <Flex gap={6} align="center" wrap>
          <Typography.Text strong>{item.title}</Typography.Text>
          {tag && (
            <Tag color={tag.color} style={{ marginInlineEnd: 0 }}>
              {overridden ? '冲突 · 用提案覆盖' : tag.label}
            </Tag>
          )}
        </Flex>
        {item.changes.map(change => (
          <ChangeLine key={change.label} change={change} />
        ))}
        {item.reason && !overridden && (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {item.reason}
          </Typography.Text>
        )}
        {item.conflict && (
          <Flex gap={8} wrap>
            <Button
              size="small"
              type={overridden ? 'default' : 'primary'}
              ghost={!overridden}
              disabled={disabled}
              onClick={() => onOverride(item.id, false)}
            >
              保留我的修改
            </Button>
            <Button
              size="small"
              type={overridden ? 'primary' : 'default'}
              ghost={overridden}
              disabled={disabled}
              onClick={() => onOverride(item.id, true)}
            >
              用提案覆盖
            </Button>
          </Flex>
        )}
      </Flex>
    </Flex>
  )
}

export function ShotDiffRow({ group, ...props }: Props): React.JSX.Element {
  return (
    <Card size="small" title={group.group}>
      <Flex vertical gap={8}>
        {group.items.map(item => (
          <DiffItem key={item.id} item={item} {...props} />
        ))}
      </Flex>
    </Card>
  )
}
