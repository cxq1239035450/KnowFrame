/**
 * @file 素材需求编辑行
 * @description 编辑一项待确认或失败的素材需求：勾选是否生成（仅已保存的项）、目标镜头（需实拍镜头不可选）、名称、用途与生图提示词，显示来源与上次失败原因，已保存的失败项可直接单张「重新生成」，也可从清单中移除。
 */
import { DeleteOutlined, ReloadOutlined } from '@ant-design/icons'
import {
  VIDEO_MAX_MATERIAL_PROMPT,
  VIDEO_MAX_MATERIAL_PURPOSE,
  VIDEO_MAX_REFERENCE_NAME,
  type VideoMaterialNeed,
  VideoMaterialNeedOrigin,
  VideoMaterialNeedStatus,
} from '@knowframe/shared'
import { Button, Checkbox, Flex, Input, Select, Tag, Tooltip, Typography } from 'antd'
import type { MaterialNeedRow, MaterialShotOption } from '../material-needs'

interface MaterialNeedRowFieldsProps {
  row: MaterialNeedRow
  need: VideoMaterialNeed | undefined
  options: MaterialShotOption[]
  checked: boolean
  disabled: boolean
  retrying?: boolean
  retryReason?: string
  onChange: (patch: Partial<MaterialNeedRow>) => void
  onCheck: (checked: boolean) => void
  onRetry?: () => void
  onRemove: () => void
}

const ROW_STYLE: React.CSSProperties = {
  padding: 12,
  borderRadius: 8,
  border: '1px solid var(--ant-color-border-secondary, #f0f0f0)',
}

export function MaterialNeedRowFields({
  row,
  need,
  options,
  checked,
  disabled,
  retrying,
  retryReason,
  onChange,
  onCheck,
  onRetry,
  onRemove,
}: MaterialNeedRowFieldsProps): React.JSX.Element {
  const failed = need?.status === VideoMaterialNeedStatus.FAILED
  return (
    <Flex vertical gap={8} style={ROW_STYLE}>
      <Flex gap={8} align="center" wrap>
        <Checkbox
          checked={checked}
          disabled={disabled || !row.id}
          onChange={event => onCheck(event.target.checked)}
          aria-label="生成这一项"
        />
        <Input
          value={row.name}
          maxLength={VIDEO_MAX_REFERENCE_NAME}
          placeholder="名称（用于分镜引用）"
          disabled={disabled}
          style={{ flex: '1 1 160px' }}
          onChange={event => onChange({ name: event.target.value })}
        />
        <Tag style={{ marginInlineEnd: 0 }}>
          {need?.origin === VideoMaterialNeedOrigin.AGENT ? 'Agent 建议' : '手动'}
        </Tag>
        {failed && <Tag color="error" style={{ marginInlineEnd: 0 }}>失败</Tag>}
        {failed && row.id && onRetry && (
          <Tooltip title={retryReason ?? '重新生成这张图片'}>
            <Button
              size="small"
              type="text"
              danger
              icon={<ReloadOutlined />}
              loading={retrying}
              disabled={disabled || Boolean(retryReason)}
              aria-label={`重新生成 ${row.name || need?.name || '该素材'}`}
              onClick={onRetry}
            />
          </Tooltip>
        )}
        {!row.id && <Tag color="warning">未保存</Tag>}
        <Button
          size="small"
          type="text"
          danger
          icon={<DeleteOutlined />}
          disabled={disabled}
          onClick={onRemove}
        >
          移除
        </Button>
      </Flex>
      <Select
        mode="multiple"
        value={row.shotIndexes}
        options={options}
        placeholder="目标镜头"
        disabled={disabled}
        onChange={(value: number[]) => onChange({ shotIndexes: value })}
      />
      <Input
        value={row.purpose}
        maxLength={VIDEO_MAX_MATERIAL_PURPOSE}
        placeholder="用途，例如：镜头 2 的使用场景氛围"
        disabled={disabled}
        onChange={event => onChange({ purpose: event.target.value })}
      />
      <Input.TextArea
        value={row.prompt}
        maxLength={VIDEO_MAX_MATERIAL_PROMPT}
        autoSize={{ minRows: 2, maxRows: 6 }}
        placeholder="生图提示词：主体、场景、角度、光线与色调；不要要求画出文字、Logo 或证书"
        disabled={disabled}
        onChange={event => onChange({ prompt: event.target.value })}
      />
      {failed && need.error && (
        <Typography.Text type="danger" style={{ fontSize: 12 }}>
          上次生成失败：{need.error}
        </Typography.Text>
      )}
    </Flex>
  )
}
