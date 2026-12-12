/**
 * @file 企业画像标签组件
 * @description 企业画像状态（生成中显示旋转图标）与置信度的标签，以及字符串列表的标签组（空列表显示“—”）。
 */
import { SyncOutlined } from '@ant-design/icons'
import type { EnterpriseProfileStatus, PersonaConfidence } from '@knowframe/shared'
import { Flex, Tag, Typography } from 'antd'
import { CONFIDENCE_META, PROFILE_STATUS_META, type TagMeta } from '../enterprise-labels'

function MetaTag({ meta, icon }: { meta: TagMeta; icon?: React.ReactNode }): React.JSX.Element {
  return (
    <Tag color={meta.color} icon={icon}>
      {meta.label}
    </Tag>
  )
}

export function ProfileStatusTag({
  status,
}: {
  status: EnterpriseProfileStatus
}): React.JSX.Element {
  return (
    <MetaTag
      meta={PROFILE_STATUS_META[status]}
      icon={status === 'generating' ? <SyncOutlined spin /> : undefined}
    />
  )
}

export function ConfidenceTag({
  confidence,
}: {
  confidence: PersonaConfidence
}): React.JSX.Element {
  return <MetaTag meta={CONFIDENCE_META[confidence]} />
}

export function ValueTags({
  values,
  color,
}: {
  values: readonly string[]
  color?: string
}): React.JSX.Element {
  if (values.length === 0) return <Typography.Text type="secondary">—</Typography.Text>
  return (
    <Flex gap={4} wrap>
      {values.map(value => (
        <Tag key={value} color={color}>
          {value}
        </Tag>
      ))}
    </Flex>
  )
}
