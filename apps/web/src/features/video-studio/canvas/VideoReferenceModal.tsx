/**
 * @file 分段视频参考设置
 * @description 以已有分析为来源，允许仅保存关联，或在用户确认后将选区提问填入创作助手。不会发送消息或改写分镜。
 */
import { VideoCameraOutlined } from '@ant-design/icons'
import { Alert, Button, Checkbox, Flex, Input, Modal, Radio, Select, Tag } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import { useCanvasSource } from '../api/canvas-reference.api'
import type { CanvasSegment } from './canvas-segments'
import { ReferenceSource } from './ReferenceSource'
import { ReferenceRange } from './ReferenceRange'
import {
  VideoBindingSchema,
  referenceDuration,
  referencePrompt,
  REFERENCE_DIMENSIONS,
  REFERENCE_PROTECTIONS,
  type VideoBinding,
} from './video-binding'

interface Props {
  segment: CanvasSegment
  segments: CanvasSegment[]
  onChangeSegment: (target: CanvasSegment) => void
  bindings: ReadonlyMap<string, VideoBinding>
  onSave: (binding?: VideoBinding) => void
  onClose: () => void
  onAsk: (prompt: string) => void
}

export function VideoReferenceModal({
  segment,
  segments,
  onChangeSegment,
  bindings,
  onSave,
  onClose,
  onAsk,
}: Props): React.JSX.Element {
  const original = bindings.get(segment.key)
  const [id, setId] = useState(original?.analysisId)
  const [selection, setSelection] = useState(original?.range)
  const [dimensions, setDimensions] = useState<VideoBinding['dimensions']>(
    original?.dimensions ?? ['运镜方式', '镜头节奏'],
  )
  const [keep, setKeep] = useState<VideoBinding['keep']>(
    original?.keep ?? [...REFERENCE_PROTECTIONS],
  )
  const [note, setNote] = useState(original?.note ?? '')
  const indices = segment.shots.map(s => s.index)
  const [partial, setPartial] = useState(
    !!original && original.shotIndices.length !== indices.length,
  )
  const [indicesPicked, setIndicesPicked] = useState(original?.shotIndices ?? indices)
  const detail = useCanvasSource(id)
  const source = detail.data
  const duration = source ? referenceDuration(source) : 0
  const shotIndices = partial ? indicesPicked : indices
  const target = Number(
    segment.shots
      .reduce((sum, s) => sum + (shotIndices.includes(s.index) ? s.endSec - s.startSec : 0), 0)
      .toFixed(2),
  )
  const range = selection ?? [0, Math.min(duration, target || segment.endSec - segment.startSec)]
  const result = VideoBindingSchema.safeParse({
    analysisId: id,
    title: source?.title,
    range,
    dimensions,
    keep,
    shotIndices,
    note,
  })
  const valid = result.success && range[1] <= duration && !detail.error ? result.data : undefined
  const prompt =
    valid && source?.result ? referencePrompt(valid, source.result.storyboard) : undefined
  return (
    <Modal
      open
      centered
      width={1160}
      onCancel={onClose}
      styles={{ body: { maxHeight: 'calc(100dvh - 210px)', overflowY: 'auto' } }}
      title={
        <Flex gap={12} align="center" wrap>
          <VideoCameraOutlined />
          视频参考设置
          <Select
            size="small"
            aria-label="关联目标分段"
            value={segment.key}
            options={segments.map(s => ({
              value: s.key,
              label: s.label + ' · ' + s.shots.map(shot => 'S' + (shot.index + 1)).join(' + '),
            }))}
            onChange={key => {
              const next = segments.find(s => s.key === key)
              if (next) onChangeSegment(next)
            }}
          />
        </Flex>
      }
      footer={
        <Flex align="center" gap={8} justify="end" wrap>
          {original && (
            <Button danger type="text" onClick={() => onSave()}>
              解除关联
            </Button>
          )}
          <span className="kf-canvas-meta" style={{ marginRight: 'auto' }}>
            关联仅保存在当前浏览器，提问需手动发送。
          </span>
          <Button onClick={onClose}>取消</Button>
          <Button
            disabled={!valid}
            onClick={() => {
              if (valid) onSave(valid)
            }}
          >
            仅保存关联
          </Button>
          <Button
            type="primary"
            disabled={!prompt}
            onClick={() => {
              if (valid && prompt) {
                onSave(valid)
                onAsk(prompt)
              }
            }}
          >
            关联并带入创作助手
          </Button>
        </Flex>
      }
    >
      <div className="kf-reference-layout">
        <Flex vertical gap={14}>
          <ReferenceSource
            source={source}
            loading={!!id && detail.isLoading}
            onSelect={next => {
              setId(next)
              setSelection(undefined)
            }}
            onRefresh={() => {
              if (id) void detail.refetch()
            }}
          />
          {detail.error ? (
            <Alert
              type="error"
              showIcon
              title={getErrorMessage(detail.error)}
              action={<Button onClick={() => void detail.refetch()}>重试</Button>}
            />
          ) : source && !duration ? (
            <Alert type="warning" title="此记录缺少有效分析，请重新选择" />
          ) : source ? (
            <ReferenceRange
              key={source.mediaUrl ?? id}
              url={source.mediaUrl}
              duration={duration}
              target={target}
              range={range}
              onChange={setSelection}
            />
          ) : (
            <div className="kf-reference-preview">选择已分析的视频后预览片段</div>
          )}
          {duration > 0 && range[1] > duration && (
            <Alert type="warning" title="原片时长已变更，请重置区间" />
          )}
          {valid && !prompt && <Alert type="warning" title="选区内没有已分析的镜头，请调整区间" />}
          <b>对应分镜</b>
          <Flex gap={6} wrap>
            {segment.shots
              .filter(s => shotIndices.includes(s.index))
              .map(s => (
                <Tag key={s.index} color="blue" title={s.caption || s.visual}>
                  S{s.index + 1} {s.startSec}–{s.endSec}s
                </Tag>
              ))}
          </Flex>
        </Flex>
        <Flex vertical gap={14}>
          <b>参考模式</b>
          <Radio.Group value="analysis">
            <Radio value="analysis">
              仅分析参考<small>使用已有分析给出建议，确认后再修改分镜。原片不传给 HappyWan。</small>
            </Radio>
            <Radio disabled value="video">
              直接视频参考<small>当前工作流暂未接入视频输入。</small>
            </Radio>
          </Radio.Group>
          <b>
            参考内容 <span className="kf-canvas-meta">可多选</span>
          </b>
          <Checkbox.Group
            className="kf-reference-options"
            value={dimensions}
            options={[...REFERENCE_DIMENSIONS]}
            onChange={setDimensions}
          />
          <b>主体保护</b>
          <Checkbox.Group
            value={keep}
            options={REFERENCE_PROTECTIONS.map(value => ({ value, label: '保留' + value }))}
            onChange={setKeep}
          />
          <b>应用范围</b>
          <Radio.Group
            className="kf-reference-scope"
            value={partial}
            onChange={e => setPartial(e.target.value === true)}
          >
            <Radio value={false}>整个 {segment.label} 段</Radio>
            <Radio value={true} disabled={indices.length < 2}>
              指定分镜
            </Radio>
          </Radio.Group>
          {partial && (
            <Checkbox.Group
              options={indices.map(i => ({ value: i, label: 'S' + (i + 1) }))}
              value={indicesPicked}
              onChange={setIndicesPicked}
            />
          )}
          <label htmlFor="kf-video-reference-note">
            <b>额外要求</b> <span className="kf-canvas-meta">选填</span>
          </label>
          <Input.TextArea
            id="kf-video-reference-note"
            rows={3}
            value={note}
            maxLength={300}
            showCount
            placeholder="例如只借鉴推进速度，保持现有产品与人物设定"
            onChange={event => setNote(event.target.value)}
          />
        </Flex>
      </div>
    </Modal>
  )
}
