/**
 * @file 段间连续运镜交互胶囊
 * @description 借鉴 n8n 连线中点动作胶囊，将第 2 列分段之间的静态衔接文字升级为可点击的交互按钮：原地一键切换独立画面、连续运镜（上段末帧起拍）、切换机位或指定某张参考图为关键帧，即时保存为新草稿版本。
 */
import { DownOutlined, LinkOutlined, PictureOutlined } from '@ant-design/icons'
import {
  VideoContinuation,
  type VideoGeneration,
  type VideoReferenceImage,
  type VideoShot,
} from '@knowframe/shared'
import { Button, Flex, Popover, Typography } from 'antd'
import { useState } from 'react'
import { referenceImageLabel } from '../reference-images'
import { canvasEditBlock } from './canvas-draft'
import { entryGuideLabel, isLinkedGuide, type CanvasSegment } from './canvas-segments'
import { useCanvasDraftSave } from './useCanvasDraftSave'

interface Props {
  generation: VideoGeneration
  segment: CanvasSegment
  references: readonly VideoReferenceImage[]
}

export function SegmentContinuityPill({
  generation,
  segment,
  references,
}: Props): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const { saving, save } = useCanvasDraftSave(generation)
  const blocked = canvasEditBlock(generation)
  const firstShot = segment.shots[0]
  const current = segment.entryGuide
  const linked = isLinkedGuide(current)
  const keyframeIndex =
    current && !linked ? references.findIndex(item => item.id === current) : -1
  const label =
    keyframeIndex >= 0
      ? `指定关键帧 · R${keyframeIndex + 1} ${referenceImageLabel(references[keyframeIndex]!, keyframeIndex)}`
      : entryGuideLabel(current)

  const choose = async (next: VideoShot['entryGuide'] | null): Promise<void> => {
    if (!firstShot) return
    setOpen(false)
    if ((next ?? undefined) === current) return
    await save({ shotGuides: [{ index: firstShot.index, entryGuide: next }] })
  }

  const options: Array<{ key: string; value: VideoShot['entryGuide'] | null; text: string; desc: string }> = [
    {
      key: 'none',
      value: null,
      text: '独立画面 · 重新起拍',
      desc: '不依赖上一段尾帧，可与上段并行生成',
    },
    {
      key: VideoContinuation.TAIL,
      value: VideoContinuation.TAIL,
      text: '连续运镜 · 上段末帧起拍',
      desc: '严格承接上一段最后一帧继续运动',
    },
    {
      key: VideoContinuation.CONTEXT,
      value: VideoContinuation.CONTEXT,
      text: '切换机位 · 上段末帧参考',
      desc: '参考上段尾帧主体与光线，允许切换景别角度',
    },
  ]

  const content = (
    <Flex vertical gap={6} style={{ width: 268 }}>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        选择 {segment.label} 首镜（S{(firstShot?.index ?? 0) + 1}）的起拍衔接策略：
      </Typography.Text>
      {options.map(opt => {
        const active = (opt.value ?? undefined) === current
        return (
          <button
            key={opt.key}
            type="button"
            disabled={Boolean(blocked) || saving}
            className={'kf-continuity-option' + (active ? ' kf-continuity-option--active' : '')}
            onClick={() => void choose(opt.value)}
          >
            <span className="kf-continuity-option__title">
              {opt.text}
              {active ? ' ✓' : ''}
            </span>
            <span className="kf-continuity-option__desc">{opt.desc}</span>
          </button>
        )
      })}
      {references.length > 0 && (
        <>
          <Typography.Text type="secondary" style={{ fontSize: 11, marginTop: 4 }}>
            或指定参考图为本段起拍关键帧：
          </Typography.Text>
          <Flex gap={4} wrap>
            {references.map((img, i) => {
              const active = current === img.id
              return (
                <Button
                  key={img.id}
                  size="small"
                  type={active ? 'primary' : 'default'}
                  icon={<PictureOutlined />}
                  disabled={Boolean(blocked) || saving}
                  onClick={() => void choose(img.id)}
                >
                  R{i + 1} {referenceImageLabel(img, i).slice(0, 6)}
                </Button>
              )
            })}
          </Flex>
        </>
      )}
    </Flex>
  )

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger="click"
      placement="bottom"
      content={content}
    >
      <button
        type="button"
        disabled={Boolean(blocked) || saving}
        aria-label={`切换 ${segment.label} 衔接方式：当前为 ${label}`}
        className={
          'kf-canvas-pill kf-canvas-pill--interactive' +
          (linked ? ' kf-canvas-pill--linked' : keyframeIndex >= 0 ? ' kf-canvas-pill--keyframe' : '')
        }
      >
        <LinkOutlined />
        <span>{label}</span>
        <DownOutlined style={{ fontSize: 10 }} />
      </button>
    </Popover>
  )
}
