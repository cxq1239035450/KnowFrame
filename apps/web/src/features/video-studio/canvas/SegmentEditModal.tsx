/**
 * @file 工作台分段宽弹窗编辑器
 * @description 为需要宽屏逐镜对照编辑的场景提供弹窗编辑：支持修改分段内各镜头的画面描述与字幕（使用 Space.Compact 替代废弃的 addonBefore，并限制主体滚动高度防止超出 800px 视口）、切换上下段并一次保存为草稿版本。首帧起拍时在第 1 段提示该段只使用首帧图、已绑定的参考图不会生效。
 */
import { RobotOutlined } from '@ant-design/icons'
import type { VideoGeneration } from '@knowframe/shared'
import { Alert, Button, Empty, Flex, Input, Modal, Space, Tag, Typography } from 'antd'
import { useState } from 'react'
import { RESOURCE_LABELS } from '../shot-resources'
import { canvasBindBlock, canvasEditBlock, type ShotTextPatch } from './canvas-draft'
import { buildCanvasSegments, formatClock } from './canvas-segments'
import { useCanvasDraftSave } from './useCanvasDraftSave'

interface Props {
  generation: VideoGeneration
  segmentKey: string
  onSegmentChange: (key: string) => void
  onClose: () => void
  onAskCopilot: (seed: string) => void
}

type ShotText = Pick<ShotTextPatch, 'visual' | 'caption'>

export function SegmentEditModal({
  generation: g,
  segmentKey,
  onSegmentChange,
  onClose,
  onAskCopilot,
}: Props): React.JSX.Element {
  const segments = buildCanvasSegments(g.shots, g.clipSplitMode)
  const position = segments.findIndex(segment => segment.key === segmentKey)
  const segment = segments[position]
  const [edits, setEdits] = useState<Record<number, ShotText>>({})
  const { saving, save } = useCanvasDraftSave(g)
  const blocked = canvasEditBlock(g)
  const firstFrameBlock = segment?.shots[0] && canvasBindBlock(g, segment.shots[0].index)
  const changes: ShotTextPatch[] = Object.entries(edits)
    .map(([index, text]) => ({ index: Number(index), ...text }))
    .filter(({ index, visual, caption }) => {
      const shot = g.shots[index]
      return shot && (shot.visual !== visual || shot.caption !== caption)
    })
  const textOf = (index: number): ShotText => {
    const shot = g.shots[index]
    return edits[index] ?? { visual: shot?.visual ?? '', caption: shot?.caption ?? '' }
  }
  const change = (index: number, patch: Partial<ShotText>): void =>
    setEdits(prev => ({ ...prev, [index]: { ...textOf(index), ...patch } }))

  const submit = async (): Promise<void> => {
    if (await save({ shots: changes })) onClose()
  }
  const ask = async (): Promise<void> => {
    if (changes.length && !blocked && !(await save({ shots: changes }))) return
    onClose()
    const shots = segment?.shots.map(shot => `第 ${shot.index + 1} 镜`).join('、') ?? ''
    onAskCopilot(`请帮我优化分段 ${segment?.label ?? ''}（${shots}）的画面描述和字幕。`)
  }
  const go = (offset: number): void => {
    const next = segments[position + offset]
    if (next) onSegmentChange(next.key)
  }

  return (
    <Modal
      open
      width={820}
      title={
        segment
          ? `编辑分段 ${segment.label} · ${formatClock(segment.startSec)}–${formatClock(segment.endSec)}`
          : '编辑分段'
      }
      onCancel={saving ? undefined : onClose}
      closable={!saving}
      styles={{ body: { maxHeight: 'calc(100vh - 230px)', overflowY: 'auto', paddingRight: 4 } }}
      footer={
        <Flex justify="space-between" gap={8} wrap>
          <Flex gap={8}>
            <Button disabled={position <= 0} onClick={() => go(-1)}>
              上一段
            </Button>
            <Button
              disabled={position < 0 || position >= segments.length - 1}
              onClick={() => go(1)}
            >
              下一段
            </Button>
            <Button icon={<RobotOutlined />} disabled={saving} onClick={() => void ask()}>
              创作助手
            </Button>
          </Flex>
          <Flex gap={8}>
            <Button disabled={saving} onClick={onClose}>
              取消
            </Button>
            <Button
              type="primary"
              loading={saving}
              disabled={!changes.length || Boolean(blocked)}
              onClick={() => void submit()}
            >
              {changes.length ? `保存 ${changes.length} 个镜头` : '保存草稿'}
            </Button>
          </Flex>
        </Flex>
      }
    >
      {!segment ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="这个分段已不存在" />
      ) : (
        <Flex vertical gap={12}>
          {firstFrameBlock && <Alert type="warning" showIcon title={firstFrameBlock} />}
          {blocked ? (
            <Alert type="info" showIcon title={blocked} />
          ) : (
            <Typography.Text type="secondary">
              修改画面描述与字幕，时间轴不变；画面中写到的素材名会自动关联。保存后需要重新审核。
            </Typography.Text>
          )}
          {segment.shots.map(shot => {
            const text = textOf(shot.index)
            return (
              <Flex key={shot.index} vertical gap={6} className="kf-segment-edit__shot">
                <Typography.Text strong>
                  镜头 S{shot.index + 1} · {shot.startSec}–{shot.endSec}s
                </Typography.Text>
                <Input.TextArea
                  aria-label={`镜头 ${shot.index + 1} 画面描述`}
                  value={text.visual}
                  disabled={Boolean(blocked) || saving}
                  autoSize={{ minRows: 4, maxRows: 10 }}
                  onChange={e => change(shot.index, { visual: e.target.value })}
                />
                <Space.Compact style={{ width: '100%' }}>
                  <span className="kf-input-prefix-tag">字幕</span>
                  <Input
                    aria-label={`镜头 ${shot.index + 1} 字幕`}
                    value={text.caption}
                    disabled={Boolean(blocked) || saving}
                    onChange={e => change(shot.index, { caption: e.target.value })}
                  />
                </Space.Compact>
                {!!shot.shot.resources?.length && (
                  <Flex gap={4} wrap>
                    {shot.shot.resources.map(resource => (
                      <Tag key={resource.name} variant="filled">
                        {RESOURCE_LABELS[resource.kind]}: {resource.name}
                      </Tag>
                    ))}
                  </Flex>
                )}
              </Flex>
            )
          })}
        </Flex>
      )}
    </Modal>
  )
}
