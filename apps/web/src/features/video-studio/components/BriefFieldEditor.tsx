/**
 * @file 脚本要点字段编辑控件
 * @description 要点卡片中单个字段的编辑控件，选项与新建表单一致：下拉与角色、预设选择改动后立即提交；文字与时长先在本地编辑，点“保存”或回车后提交，清空表示改回默认。只负责取值，来源标记与保存由调用方处理。
 */
import {
  VIDEO_CONTENT_STYLE_PRESETS,
  VIDEO_DURATION_MAX_SEC,
  VIDEO_DURATION_MIN_SEC,
  VIDEO_MAX_CORE_MESSAGE,
  VIDEO_MAX_CREATIVE_BRIEF,
  VIDEO_MAX_INPUT_TEXT,
  VIDEO_MAX_STYLE,
  VIDEO_MAX_TARGET_BUYER,
  VIDEO_VISUAL_STYLE_PRESETS,
  VideoContentDirection,
  type VideoBriefFieldKey,
  type VideoBriefFields,
} from '@knowframe/shared'
import { AutoComplete, Button, Flex, Input, InputNumber, Select, type SelectProps } from 'antd'
import { useState } from 'react'
import { useIndustryTopics } from '../api/video-studio.api'
import { PLACEMENT_OPTION_GROUPS } from '../publish-options'
import { BRIEF_SELECT_OPTIONS, briefEditorKind } from '../video-brief-view'
import { CharacterSelectControl } from './CharacterField'
import { TradePresetPicker } from './TradePresetPicker'

const TEXT_MAX: Partial<Record<VideoBriefFieldKey, number>> = {
  inputText: VIDEO_MAX_INPUT_TEXT,
  creativeBrief: VIDEO_MAX_CREATIVE_BRIEF,
  coreMessage: VIDEO_MAX_CORE_MESSAGE,
  targetBuyer: VIDEO_MAX_TARGET_BUYER,
  contentStyle: VIDEO_MAX_STYLE,
  visualStyle: VIDEO_MAX_STYLE,
}

const STYLE_OPTIONS: Partial<Record<VideoBriefFieldKey, { value: string }[]>> = {
  contentStyle: VIDEO_CONTENT_STYLE_PRESETS.map(preset => ({ value: preset.label })),
  visualStyle: VIDEO_VISUAL_STYLE_PRESETS.map(preset => ({ value: preset.label })),
}

interface Props {
  fieldKey: VideoBriefFieldKey
  fields: VideoBriefFields
  onCommit: (value: unknown) => void
  onCancel: () => void
}

function TopicSelect({
  value,
  onCommit,
}: {
  value?: string
  onCommit: Props['onCommit']
}): React.JSX.Element {
  const topics = useIndustryTopics()
  return (
    <Select
      autoFocus
      allowClear
      showSearch={{ optionFilterProp: 'label' }}
      size="small"
      style={{ width: '100%' }}
      placeholder="不限行业"
      value={value}
      loading={topics.isLoading}
      options={(topics.data?.items ?? []).map(topic => ({
        value: topic.id,
        label: topic.enabled ? topic.name : `${topic.name}（已停用）`,
      }))}
      onChange={onCommit}
    />
  )
}

function DraftEditor({ fieldKey, fields, onCommit, onCancel }: Props): React.JSX.Element {
  const kind = briefEditorKind(fieldKey)
  const initial = fields[fieldKey]
  const [draft, setDraft] = useState<string | number | null>(
    typeof initial === 'string' || typeof initial === 'number' ? initial : null,
  )
  const commit = (): void => onCommit(draft ?? undefined)
  const maxLength = TEXT_MAX[fieldKey]
  const input = (): React.JSX.Element => {
    if (kind === 'number') {
      return (
        <InputNumber
          autoFocus
          size="small"
          min={VIDEO_DURATION_MIN_SEC}
          max={VIDEO_DURATION_MAX_SEC}
          precision={0}
          suffix="秒"
          style={{ width: '100%' }}
          value={typeof draft === 'number' ? draft : null}
          onChange={value => setDraft(value)}
          onPressEnter={commit}
        />
      )
    }
    const text = typeof draft === 'string' ? draft : ''
    if (kind === 'style') {
      return (
        <AutoComplete
          autoFocus
          allowClear
          size="small"
          style={{ width: '100%' }}
          options={STYLE_OPTIONS[fieldKey]}
          maxLength={maxLength}
          value={text}
          onChange={value => setDraft(value)}
        />
      )
    }
    if (kind === 'text') {
      return (
        <Input
          autoFocus
          size="small"
          maxLength={maxLength}
          value={text}
          onChange={event => setDraft(event.target.value)}
          onPressEnter={commit}
        />
      )
    }
    return (
      <Input.TextArea
        autoFocus
        autoSize={{ minRows: 2, maxRows: 8 }}
        maxLength={maxLength}
        showCount
        value={text}
        onChange={event => setDraft(event.target.value)}
      />
    )
  }
  return (
    <Flex vertical gap={6}>
      {input()}
      <Flex gap={6} justify="flex-end">
        <Button size="small" onClick={onCancel}>
          取消
        </Button>
        <Button size="small" type="primary" onClick={commit}>
          保存
        </Button>
      </Flex>
    </Flex>
  )
}

export function BriefFieldEditor(props: Props): React.JSX.Element {
  const { fieldKey, fields, onCommit, onCancel } = props
  const kind = briefEditorKind(fieldKey)
  const value = fields[fieldKey]
  if (kind === 'topic') {
    return <TopicSelect value={typeof value === 'string' ? value : undefined} onCommit={onCommit} />
  }
  if (kind === 'characters') {
    return (
      <Flex vertical gap={6}>
        <CharacterSelectControl value={fields.characterIds} onChange={onCommit} />
        <Button size="small" style={{ alignSelf: 'flex-end' }} onClick={onCancel}>
          完成
        </Button>
      </Flex>
    )
  }
  if (kind === 'preset') {
    return (
      <TradePresetPicker
        direction={fields.contentDirection ?? VideoContentDirection.PRODUCT}
        value={fields.presetId}
        onChange={onCommit}
      />
    )
  }
  if (kind === 'placement' || kind === 'select') {
    const options: SelectProps['options'] =
      kind === 'placement' ? PLACEMENT_OPTION_GROUPS : BRIEF_SELECT_OPTIONS[fieldKey]
    return (
      <Select
        autoFocus
        defaultOpen
        allowClear
        size="small"
        style={{ width: '100%' }}
        popupMatchSelectWidth={false}
        value={typeof value === 'string' ? value : undefined}
        placeholder="使用默认值"
        options={options}
        onChange={onCommit}
        onOpenChange={open => {
          if (!open) onCancel()
        }}
      />
    )
  }
  return <DraftEditor {...props} />
}
