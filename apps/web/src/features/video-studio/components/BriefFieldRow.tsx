/**
 * @file 脚本要点字段行
 * @description 要点卡片中的一行：字段名称、当前取值（未填写时显示创建将使用的默认值）、来源标签（对话提取 / 手动 / 默认）与编辑入口；缺项高亮。开关类字段直接切换，其他字段点“修改”后展开编辑控件，提交后收起。
 */
import { EditOutlined } from '@ant-design/icons'
import {
  VIDEO_BRIEF_FIELD_LABELS,
  type VideoBriefFieldKey,
  type VideoBriefState,
} from '@knowframe/shared'
import { Button, Flex, Switch, Tag, Typography, theme } from 'antd'
import { useState } from 'react'
import {
  briefDefaultValue,
  briefEditorKind,
  type BriefLookups,
  briefSourceMeta,
  describeBriefField,
} from '../video-brief-view'
import { BriefFieldEditor } from './BriefFieldEditor'

interface Props {
  fieldKey: VideoBriefFieldKey
  brief: VideoBriefState
  lookups: BriefLookups
  missing: boolean
  disabled: boolean
  onChange: (key: VideoBriefFieldKey, value: unknown) => void
}

export function BriefFieldRow({
  fieldKey,
  brief,
  lookups,
  missing,
  disabled,
  onChange,
}: Props): React.JSX.Element {
  const { token } = theme.useToken()
  const [editing, setEditing] = useState(false)
  const label = VIDEO_BRIEF_FIELD_LABELS[fieldKey]
  const view = describeBriefField(brief.fields, fieldKey, lookups)
  const source = briefSourceMeta(brief, fieldKey)
  const isSwitch = briefEditorKind(fieldKey) === 'switch'
  const commit = (value: unknown): void => {
    onChange(fieldKey, value)
    setEditing(false)
  }
  const renderValue = (): React.JSX.Element => {
    if (editing && !disabled) {
      return (
        <BriefFieldEditor
          fieldKey={fieldKey}
          fields={brief.fields}
          onCommit={commit}
          onCancel={() => setEditing(false)}
        />
      )
    }
    if (isSwitch) {
      const checked = (brief.fields[fieldKey] ?? briefDefaultValue(brief.fields, fieldKey)) === true
      return (
        <Flex align="center" gap={8}>
          <Switch
            size="small"
            aria-label={label}
            checked={checked}
            disabled={disabled}
            onChange={next => onChange(fieldKey, next)}
          />
          <Typography.Text type={view.unset ? 'secondary' : undefined}>{view.text}</Typography.Text>
        </Flex>
      )
    }
    return (
      <Typography.Paragraph
        type={view.unset ? 'secondary' : undefined}
        ellipsis={{ rows: 3, expandable: 'collapsible' }}
        className="pre-wrap"
        style={{ margin: 0 }}
      >
        {view.text}
      </Typography.Paragraph>
    )
  }
  return (
    <div
      className="brief-field-row"
      data-missing={missing || undefined}
      style={{
        borderRadius: token.borderRadiusSM,
        background: missing ? token.colorWarningBg : undefined,
        boxShadow: missing ? `inset 0 0 0 1px ${token.colorWarningBorder}` : undefined,
      }}
    >
      <Flex align="flex-start" gap={8}>
        <Typography.Text type="secondary" className="brief-field-label">
          {label}
        </Typography.Text>
        <div style={{ flex: 1, minWidth: 0 }}>{renderValue()}</div>
        <Flex align="center" gap={2}>
          <Tag color={source.color} style={{ marginInlineEnd: 0 }}>
            {source.label}
          </Tag>
          {!isSwitch && (
            <Button
              type="text"
              size="small"
              icon={<EditOutlined />}
              aria-label={`修改${label}`}
              aria-expanded={editing}
              disabled={disabled}
              onClick={() => setEditing(value => !value)}
            />
          )}
        </Flex>
      </Flex>
    </div>
  )
}
