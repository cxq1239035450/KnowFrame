/**
 * @file 视频审核建议分组
 * @description 按素材、剧本、运镜分组展示审核建议，各组独立勾选。传入处理状态时每条显示待处理、已处理或忽略，完成补充素材、转为素材需求或定向优化后自动标为已处理；补充素材、定向优化和完整重写分别确认，定向优化只接收当前组的建议。
 */
import { type Scorecard, type VideoGeneration, VideoRevisionTarget } from '@knowframe/shared'
import { Button, Flex, Tabs, Typography } from 'antd'
import { useState } from 'react'
import {
  SuggestionStatus,
  type SuggestionTracking,
  suggestionKey,
  suggestionStatusOf,
} from '../review-suggestion-status'
import {
  REVIEW_GROUP_TABS,
  type ScriptSuggestion,
  scriptSuggestions,
  selectedSuggestions,
  suggestionText,
} from '../script-review'
import { ReviewMaterialsModal } from './ReviewMaterialsModal'
import { ReviewSuggestionGroup } from './ReviewSuggestionGroup'
import { ScriptRevisionModal } from './ScriptRevisionModal'

export interface ReviewSuggestionListProps {
  generation: VideoGeneration
  /** 工作台点击某个审核类别时直接定位到该组，常规审核页仍按建议选择。 */
  initialGroup?: ScriptSuggestion['group']
  review: Scorecard | null
  disabled: boolean
  revisionDisabledReason?: string
  tracking?: Pick<SuggestionTracking, 'statuses' | 'mark'>
  /** 把素材建议转为素材需求草稿；不传时素材组只能上传 */
  onConvert?: (items: ScriptSuggestion[]) => void
  convertDisabledReason?: string
}

type Group = ScriptSuggestion['group']
const GROUPS = ['materials', VideoRevisionTarget.SCRIPT, VideoRevisionTarget.CAMERA] as const

export function ReviewSuggestionList({
  generation,
  initialGroup,
  review,
  disabled,
  revisionDisabledReason,
  tracking,
  onConvert,
  convertDisabledReason,
}: ReviewSuggestionListProps): React.JSX.Element {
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
  const markDone = (items: readonly ScriptSuggestion[]): void =>
    tracking?.mark(items.map(suggestionKey), SuggestionStatus.DONE)

  const groupTab = (group: Group) => {
    const options = suggestions.flatMap((item, i) => (item.group === group ? [i] : []))
    const pending = tracking
      ? options.filter(i => {
          const item = suggestions[i]
          return item && suggestionStatusOf(tracking.statuses, item) === SuggestionStatus.PENDING
        }).length
      : 0
    const updateSelection = (next: number[]): void => {
      setSelected(previous => [...previous.filter(i => !options.includes(i)), ...next])
    }
    return {
      key: group,
      label: tracking
        ? `${REVIEW_GROUP_TABS[group]}（${pending ? `${pending} 条待处理` : options.length ? '已处理' : '无'}）`
        : `${REVIEW_GROUP_TABS[group]} (${options.length})`,
      children: (
        <ReviewSuggestionGroup
          group={group}
          suggestions={suggestions}
          shots={generation.shots}
          options={options}
          checked={options.filter(i => selected.includes(i))}
          blocked={group === 'materials' ? disabled : noRevision || !generation.shots.length}
          tracking={tracking}
          convert={
            onConvert && {
              disabledReason: convertDisabledReason,
              run: items => {
                onConvert(items)
                updateSelection([])
              },
            }
          }
          onSelect={updateSelection}
          onOpen={() => setDialog(group)}
        />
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
          defaultActiveKey={
            initialGroup ?? GROUPS.find(group => suggestions.some(item => item.group === group))
          }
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
          onDone={
            tracking &&
            (() => {
              markDone(scoped)
              close()
            })
          }
        />
      ) : (
        dialog && (
          <ScriptRevisionModal
            generation={generation}
            target={dialog}
            suggestions={scoped}
            disabled={noRevision}
            onClose={close}
            onDone={() => markDone(scoped)}
          />
        )
      )}
    </Flex>
  )
}
