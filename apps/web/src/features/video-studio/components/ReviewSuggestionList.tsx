/**
 * @file 视频审核建议分组
 * @description 各组独立勾选。补充图片、定向优化和完整重写分别确认，定向优化只接收当前组的建议。
 */
import { type Scorecard, type VideoGeneration, VideoRevisionTarget } from '@knowframe/shared'
import { Button, Checkbox, Flex, Tabs, Typography } from 'antd'
import { useState } from 'react'
import {
  REVIEW_GROUPS,
  type ScriptSuggestion,
  scriptSuggestions,
  selectedSuggestions,
  suggestionText,
} from '../script-review'
import { ReviewMaterialsModal } from './ReviewMaterialsModal'
import { ScriptRevisionModal } from './ScriptRevisionModal'

interface Props {
  generation: VideoGeneration
  review: Scorecard | null
  disabled: boolean
  revisionDisabledReason?: string
}

type Group = ScriptSuggestion['group']
const GROUPS = ['materials', VideoRevisionTarget.SCRIPT, VideoRevisionTarget.CAMERA] as const

export function ReviewSuggestionList({
  generation,
  review,
  disabled,
  revisionDisabledReason,
}: Props): React.JSX.Element {
  const [selected, setSelected] = useState<number[]>([])
  const [dialog, setDialog] = useState<Group | 'rewrite'>()
  const suggestions = review ? scriptSuggestions(review, generation.shots) : []
  const scoped = selectedSuggestions(
    suggestions,
    selected,
    dialog === 'rewrite' ? undefined : dialog,
  )
  const noRevision = disabled || Boolean(revisionDisabledReason)
  const close = (): void => setDialog(undefined)

  const groupTab = (group: Group) => {
    const options = suggestions.flatMap((item, i) => (item.group === group ? [i] : []))
    const checked = options.filter(i => selected.includes(i))
    const uploading = group === 'materials'
    const blocked = uploading ? disabled : noRevision || !generation.shots.length
    const updateSelection = (next: number[]): void => {
      setSelected(previous => [...previous.filter(i => !options.includes(i)), ...next])
    }
    return {
      key: group,
      label: `${REVIEW_GROUPS[group]} (${options.length})`,
      children: (
        <Flex vertical gap={10}>
          {options.length ? (
            <Checkbox.Group<number> value={checked} onChange={updateSelection} disabled={blocked}>
              <Flex vertical gap={8} style={{ maxHeight: 220, overflowY: 'auto', width: '100%' }}>
                {options.map(index => {
                  const suggestion = suggestions[index]
                  return (
                    suggestion && (
                      <Checkbox key={index} value={index} style={{ alignItems: 'flex-start' }}>
                        <Typography.Text strong>{suggestion.label}</Typography.Text>
                        <span style={{ display: 'block', whiteSpace: 'pre-wrap' }}>
                          {suggestion.detail}
                        </span>
                      </Checkbox>
                    )
                  )
                })}
              </Flex>
            </Checkbox.Group>
          ) : (
            <Typography.Text type="secondary">本组暂无修改建议。</Typography.Text>
          )}
          <Flex gap={10} wrap align="center">
            <Button
              disabled={blocked || (options.length > 0 && !checked.length)}
              onClick={() => setDialog(group)}
            >
              {REVIEW_GROUPS[group]}
              {checked.length > 0 && `（已选 ${checked.length} 条）`}
            </Button>
            {options.length > 1 && (
              <Button
                type="link"
                size="small"
                disabled={blocked}
                onClick={() => updateSelection(checked.length === options.length ? [] : options)}
              >
                {checked.length === options.length ? '清空本组' : '全选本组'}
              </Button>
            )}
            {!uploading && !generation.shots.length && (
              <Typography.Text type="secondary">缺少分镜，请完整重写脚本。</Typography.Text>
            )}
          </Flex>
        </Flex>
      ),
    }
  }

  return (
    <Flex vertical align="start" gap={8}>
      {review && (
        <Tabs
          style={{ width: '100%' }}
          tabBarGutter={20}
          size="small"
          defaultActiveKey={GROUPS.find(group => suggestions.some(item => item.group === group))}
          items={GROUPS.map(groupTab)}
        />
      )}
      {revisionDisabledReason && (
        <Typography.Text type="secondary">{revisionDisabledReason}</Typography.Text>
      )}
      <Button type="link" size="small" disabled={noRevision} onClick={() => setDialog('rewrite')}>
        完整重写脚本{selected.length > 0 && `（带入共 ${selected.length} 条意见）`}
      </Button>
      {dialog === 'materials' ? (
        <ReviewMaterialsModal
          generation={generation}
          suggestions={scoped.map(suggestionText)}
          onClose={close}
        />
      ) : (
        dialog && (
          <ScriptRevisionModal
            generation={generation}
            target={dialog}
            suggestions={scoped}
            disabled={noRevision}
            onClose={close}
          />
        )
      )}
    </Flex>
  )
}
