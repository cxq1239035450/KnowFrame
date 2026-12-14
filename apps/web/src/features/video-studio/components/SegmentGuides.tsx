/**
 * @file 分段画面引导
 * @description 为分组或逐镜模式选择上段末帧、末帧参考或任务内指定关键帧，显示会改变后续复用的依赖。
 */
import {
  VideoContinuation as Guide,
  type VideoClipSegment,
  type VideoReferenceImage,
} from '@knowframe/shared'
import { Button, Flex, Image, Select, Typography } from 'antd'
import { suggestGuides, isLinked } from '../segment-guidance'
import type { ShotDraft } from '../shots'

interface Props {
  shots: ShotDraft[]
  segments: VideoClipSegment[]
  references: VideoReferenceImage[]
  disabled: boolean
  onChange: (shots: ShotDraft[]) => void
}

export function SegmentGuides({
  shots,
  segments,
  references,
  disabled,
  onChange,
}: Props): React.JSX.Element | null {
  if (segments.length < 2) return null
  const update = (indices: number[], entryGuide?: string): void =>
    onChange(
      shots.map((shot, i) => {
        if (!indices.includes(i)) return shot
        const next = { ...shot }
        if (entryGuide) next.entryGuide = entryGuide
        else delete next.entryGuide
        return next
      }),
    )
  const starts = segments.slice(1).map(s => s.shotIndex)
  const suggested = suggestGuides(shots, segments)
  const added = starts.filter(i => suggested[i] !== shots[i]).length
  const linked = starts.filter(i => isLinked(shots[i]?.entryGuide)).length
  return (
    <Flex vertical gap={10}>
      <Flex align="center" gap={6} wrap>
        <Typography.Text strong>片段衔接</Typography.Text>
        <Button size="small" disabled={disabled || !added} onClick={() => onChange(suggested)}>
          按章衔接{added ? ' +' + added : ''}
        </Button>
        <Button disabled={disabled} size="small" onClick={() => update(starts, Guide.TAIL)}>
          全部连续
        </Button>
        <Button disabled={disabled} size="small" type="text" onClick={() => update(starts)}>
          全部独立
        </Button>
      </Flex>
      <Typography.Text type="secondary">
        {segments.length - linked} 个独立起点 · {linked}{' '}
        段依赖上游。按章衔接仅补充末帧参考，保留已有引导。在分组断点、场景或主体引用切换处及约每 20
        秒重新起拍。请核对切点后再送审。
      </Typography.Text>
      {segments.slice(1).map(({ shotIndex, startSec }, i) => {
        const value = shots[shotIndex]?.entryGuide
        const selected = references.find(ref => ref.id === value)
        const invalid = value && !selected && value !== Guide.TAIL && value !== Guide.CONTEXT
        return (
          <Flex align="center" gap={8} key={shotIndex} wrap>
            <Typography.Text>
              第 {i + 2} 段 · {startSec}s
            </Typography.Text>
            <Select
              aria-label={'第 ' + (i + 2) + ' 段引导'}
              style={{ minWidth: 172, flex: 1 }}
              disabled={disabled}
              value={value ?? ''}
              status={invalid ? 'error' : undefined}
              onChange={guide => update([shotIndex], guide)}
              options={[
                { value: '', label: '独立画面' },
                { value: Guide.TAIL, label: '连续运镜 · 末帧起拍' },
                { value: Guide.CONTEXT, label: '切换机位 · 末帧参考' },
                ...references.map((r, n) => ({
                  value: r.id,
                  label: '指定关键帧 · ' + (r.name || '参考图 ' + (n + 1)),
                })),
                ...(invalid ? [{ value, label: '关键帧已删除', disabled: true }] : []),
              ]}
            />
            {selected && (
              <Image
                width={46}
                height={38}
                style={{ objectFit: 'contain' }}
                src={selected.imageUrl}
                alt={'第 ' + (i + 2) + ' 段关键帧'}
              />
            )}
          </Flex>
        )
      })}
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        同机位用末帧起拍，换机位用末帧参考保留产品图。切场景选独立画面，或在素材页上传参考图后指定关键帧。末帧起拍与指定关键帧仅送一张图。重做前段会影响连续后段的费用。
      </Typography.Text>
    </Flex>
  )
}
