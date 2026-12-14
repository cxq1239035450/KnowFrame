/**
 * @file 生成前分段确认清单
 * @description 按服务端返回的分镜范围与计费素材时长逐段确认。同段内的分镜共享一次提交，重试和重做只能选择整段。
 */
import {
  VideoClipPlanAction as Action,
  type VideoClipPlanItem,
  type VideoShot,
  videoSegmentLabel,
  WHOLE_VIDEO_SHOT_INDEX,
} from '@knowframe/shared'
import { Checkbox, Tag } from 'antd'
import { PLAN_LABELS, selectableClip } from '../clip-plan'

interface Props {
  items: VideoClipPlanItem[]
  shots: VideoShot[]
  selected: readonly string[]
  disabled: boolean
  onToggle: (id: string, checked: boolean) => void
}

export function ClipPlanList({
  items,
  shots,
  selected,
  disabled,
  onToggle,
}: Props): React.JSX.Element {
  return (
    <div className="video-plan-items">
      {items.map((item, index) => {
        const id = item.clipId
        const checked = Boolean(id && selectableClip(item) && selected.includes(id))
        const whole = item.shotIndex === WHOLE_VIDEO_SHOT_INDEX
        const from = whole ? shots[0] : shots[item.shotIndex]
        const to = whole ? shots.at(-1) : shots[item.shotEndIndex ?? item.shotIndex]
        const label = videoSegmentLabel(item)
        const action = item.action === Action.FAILED ? '重试' : '重做'
        return (
          <div key={item.shotIndex} className="video-plan-row">
            <div>
              <strong>
                第 {index + 1} 段 · {label}
              </strong>
              <small>
                {from && to && `${from.startSec}–${to.endSec} 秒 · `}素材 {item.durationSec} 秒
              </small>
            </div>
            <Tag
              color={
                checked || item.action === Action.CREATE
                  ? 'blue'
                  : item.action === Action.REUSE
                    ? 'success'
                    : 'default'
              }
            >
              {PLAN_LABELS[checked ? Action.REDO : item.action]}
            </Tag>
            {id && selectableClip(item) && (
              <Checkbox
                aria-label={action + label}
                checked={checked}
                disabled={disabled}
                onChange={e => onToggle(id, e.target.checked)}
              >
                {action}
                {whole || item.shotEndIndex !== undefined ? '整段' : ''}
              </Checkbox>
            )}
          </div>
        )
      })}
    </div>
  )
}
