/**
 * @file 生成前分段确认清单
 * @description 按服务端返回的分镜范围、时间段、运镜衔接策略与绑定素材逐段卡片化展示；同段内的分镜共享一次提交，已保存与失败片段可在右侧勾选整段重做或重试。
 */
import {
  VideoClipPlanAction as Action,
  VideoContinuation,
  type VideoClipPlanItem,
  type VideoShot,
  videoSegmentLabel,
  WHOLE_VIDEO_SHOT_INDEX,
} from '@knowframe/shared'
import { Checkbox, Tag } from 'antd'
import { PLAN_LABELS, selectableClip } from '../clip-plan'

function guideSummary(shot: VideoShot | undefined, isFirst: boolean): string {
  if (isFirst) return '首段起拍'
  const guide = shot?.entryGuide
  if (guide === VideoContinuation.TAIL) return '连续运镜 · 上段末帧起拍'
  if (guide === VideoContinuation.CONTEXT) return '切换机位 · 上段末帧参考'
  if (guide) return '指定关键帧起拍'
  return '独立画面起拍'
}

function segmentResourceSummary(
  shots: readonly VideoShot[],
  fromIndex: number,
  toIndex: number,
): string {
  const names = new Set<string>()
  for (let i = fromIndex; i <= toIndex; i++) {
    for (const res of shots[i]?.resources ?? []) {
      names.add(res.name)
    }
  }
  if (names.size === 0) return ''
  const list = [...names]
  return list.length <= 2
    ? `关联 ${list.join('、')}`
    : `关联 ${list.slice(0, 2).join('、')} 等 ${list.length} 项`
}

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
        const startIdx = whole ? 0 : item.shotIndex
        const endIdx = whole ? Math.max(0, shots.length - 1) : (item.shotEndIndex ?? item.shotIndex)
        const from = shots[startIdx]
        const to = shots[endIdx]
        const label = videoSegmentLabel(item)
        const action = item.action === Action.FAILED ? '重试' : '重做'
        const effectiveAction = checked ? Action.REDO : item.action
        const resources = segmentResourceSummary(shots, startIdx, endIdx)
        const subparts = [
          from && to ? `${from.startSec}–${to.endSec} 秒` : undefined,
          `素材 ${item.durationSec} 秒`,
          guideSummary(from, index === 0),
          resources || undefined,
        ].filter(Boolean)

        const tagColor =
          effectiveAction === Action.CREATE || effectiveAction === Action.REDO
            ? 'blue'
            : effectiveAction === Action.REUSE
              ? 'success'
              : effectiveAction === Action.FAILED
                ? 'error'
                : 'default'

        const tagLabel =
          effectiveAction === Action.CREATE
            ? `${PLAN_LABELS[Action.CREATE]} · ${item.durationSec}s`
            : effectiveAction === Action.REUSE
              ? `${PLAN_LABELS[Action.REUSE]} (0s)`
              : PLAN_LABELS[effectiveAction]

        return (
          <div key={item.shotIndex} className="video-plan-row">
            <div className="video-plan-row__info">
              <strong>
                分段 P{index + 1} · 第 {index + 1} 段 · {label}
              </strong>
              <small>{subparts.join(' · ')}</small>
            </div>
            <div className="video-plan-row__actions">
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
              <Tag variant="filled" color={tagColor} style={{ marginInlineEnd: 0 }}>
                {tagLabel}
              </Tag>
            </div>
          </div>
        )
      })}
    </div>
  )
}
