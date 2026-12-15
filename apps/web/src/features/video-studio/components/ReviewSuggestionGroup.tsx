/**
 * @file 审核建议分组内容
 * @description 素材、剧本或运镜一组建议的勾选列表与操作：素材组提供“转为素材需求”（仅限不涉及实拍的建议）和“上传/从素材库选择”，剧本与运镜组提供定向优化；可全选本组。只回传勾选与操作意图，弹窗与转换由调用方处理。
 */
import { type VideoShot, VideoRevisionTarget } from '@knowframe/shared'
import { Button, Checkbox, Flex, Tooltip, Typography } from 'antd'
import { isLiveFootageSuggestion } from '../material-suggestions'
import {
  type SuggestionTracking,
  suggestionKey,
  suggestionStatusOf,
} from '../review-suggestion-status'
import { REVIEW_GROUPS, type ScriptSuggestion } from '../script-review'
import { ReviewSuggestionItem } from './ReviewSuggestionItem'

type Group = ScriptSuggestion['group']

interface Props {
  group: Group
  suggestions: readonly ScriptSuggestion[]
  shots: readonly VideoShot[]
  options: number[]
  checked: number[]
  blocked: boolean
  tracking?: Pick<SuggestionTracking, 'statuses' | 'mark'>
  /** 素材组的转为素材需求；不传时不显示 */
  convert?: { run: (items: ScriptSuggestion[]) => void; disabledReason?: string }
  onSelect: (next: number[]) => void
  onOpen: () => void
}

const ACTION_LABELS: Record<Group, string> = {
  materials: '上传/从素材库选择',
  [VideoRevisionTarget.SCRIPT]: REVIEW_GROUPS[VideoRevisionTarget.SCRIPT],
  [VideoRevisionTarget.CAMERA]: REVIEW_GROUPS[VideoRevisionTarget.CAMERA],
}

export function ReviewSuggestionGroup({
  group,
  suggestions,
  shots,
  options,
  checked,
  blocked,
  tracking,
  convert,
  onSelect,
  onOpen,
}: Props): React.JSX.Element {
  const materials = group === 'materials'
  const picked = checked.flatMap(i => suggestions[i] ?? [])
  const convertible = picked.filter(item => !isLiveFootageSuggestion(item, shots))
  const convertReason =
    convert?.disabledReason ??
    (!picked.length
      ? '请先勾选建议'
      : !convertible.length
        ? '所选建议涉及实拍，请上传实拍素材'
        : undefined)

  return (
    <Flex vertical gap={10}>
      {options.length ? (
        <Checkbox.Group<number> value={checked} onChange={onSelect} disabled={blocked}>
          <Flex vertical gap={8} style={{ maxHeight: 280, overflowY: 'auto', width: '100%' }}>
            {options.map(index => {
              const suggestion = suggestions[index]
              return (
                suggestion && (
                  <ReviewSuggestionItem
                    key={index}
                    index={index}
                    suggestion={suggestion}
                    live={materials && isLiveFootageSuggestion(suggestion, shots)}
                    status={tracking && suggestionStatusOf(tracking.statuses, suggestion)}
                    onStatus={
                      tracking && (status => tracking.mark([suggestionKey(suggestion)], status))
                    }
                  />
                )
              )
            })}
          </Flex>
        </Checkbox.Group>
      ) : (
        <Typography.Text type="secondary">本组暂无修改建议。</Typography.Text>
      )}
      <Flex gap={10} wrap align="center">
        {materials && convert && options.length > 0 && (
          <Tooltip title={convertReason}>
            <Button
              disabled={blocked || Boolean(convertReason)}
              onClick={() => convert.run(picked)}
            >
              转为素材需求{convertible.length > 0 && `（${convertible.length} 条）`}
            </Button>
          </Tooltip>
        )}
        <Button disabled={blocked || (options.length > 0 && !checked.length)} onClick={onOpen}>
          {ACTION_LABELS[group]}
          {checked.length > 0 && `（已选 ${checked.length} 条）`}
        </Button>
        {options.length > 1 && (
          <Button
            type="link"
            size="small"
            disabled={blocked}
            onClick={() => onSelect(checked.length === options.length ? [] : options)}
          >
            {checked.length === options.length ? '清空本组' : '全选本组'}
          </Button>
        )}
        {!materials && !shots.length && (
          <Typography.Text type="secondary">缺少分镜，请完整重写脚本。</Typography.Text>
        )}
      </Flex>
    </Flex>
  )
}
