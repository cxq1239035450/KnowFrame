/**
 * @file 单条分镜编辑行
 * @description 展示单条分镜的生成段边界、起止时间调节、是否不含主产品设定图、大屏编辑/拆分/删除按钮、画面运镜输入框及已绑定的参考图胶囊。
 */
import {
  DeleteOutlined,
  ExpandOutlined,
  PictureOutlined,
  ScissorOutlined,
} from '@ant-design/icons'
import {
  findVideoResourceMentions,
  VIDEO_MAX_SHOT_VISUAL,
  type VideoClipSegment,
  VideoClipSplitMode,
  type VideoReferenceImage,
  type VideoShot,
} from '@knowframe/shared'
import { Button, Checkbox, Flex, Input, InputNumber, Popconfirm, Tooltip, Typography } from 'antd'
import type React from 'react'
import { coversShot } from '../clip-segments'
import { formatSec } from '../shots'
import { ShotSegmentRow } from './ShotSegmentRow'

interface Props {
  index: number
  shot: VideoShot
  nextShot: VideoShot | undefined
  rows: readonly VideoShot[]
  segments: VideoClipSegment[]
  references: VideoReferenceImage[]
  splitMode: VideoClipSplitMode
  firstFrameOnly: boolean
  hasProductSheet?: boolean
  disabled: boolean
  maxReached: boolean
  canRemove: boolean
  onGroupStartChange: (checked: boolean) => void
  onEndSecChange: (endSec: number) => void
  onOmitProductSheetChange: (omit: boolean) => void
  onVisualChange: (visual: string) => void
  onOpenEditor: (resourceName?: string) => void
  onSplit: () => void
  onRemove: () => void
}

export function ShotRowCard({
  index,
  shot,
  nextShot,
  rows,
  segments,
  references,
  splitMode,
  firstFrameOnly,
  hasProductSheet,
  disabled,
  maxReached,
  canRemove,
  onGroupStartChange,
  onEndSecChange,
  onOmitProductSheetChange,
  onVisualChange,
  onOpenEditor,
  onSplit,
  onRemove,
}: Props): React.JSX.Element {
  const label = '镜头 ' + (index + 1)
  const used = [
    ...new Set(findVideoResourceMentions(shot.visual, shot.resources ?? []).map(m => m.resource)),
  ]
  const start = Math.round(shot.startSec * 10)
  const end = Math.round(shot.endSec * 10)
  const length = (end - start) / 10
  return (
    <div className="video-shot">
      <ShotSegmentRow
        segments={segments}
        index={index}
        entryGuide={
          rows[segments.find(segment => coversShot(segment, index))?.shotIndex ?? -1]?.entryGuide
        }
        manual={Boolean(shot.startNewGroup)}
        smart={splitMode === VideoClipSplitMode.SMART}
        firstFrameOnly={firstFrameOnly}
        disabled={disabled}
        onChange={onGroupStartChange}
      />
      <Flex align="center" gap={8} wrap>
        <Typography.Text strong>{label}</Typography.Text>
        <Typography.Text type="secondary">{formatSec(shot.startSec)} 至</Typography.Text>
        {nextShot ? (
          <InputNumber
            size="small"
            min={(start + 1) / 10}
            max={(Math.round(nextShot.endSec * 10) - 1) / 10}
            step={0.1}
            precision={1}
            aria-label={label + '结束时间（秒）'}
            value={shot.endSec}
            suffix="秒"
            disabled={disabled}
            onChange={v => {
              if (v !== null) onEndSecChange(v)
            }}
          />
        ) : (
          <Typography.Text type="secondary">{formatSec(shot.endSec)}</Typography.Text>
        )}
        <Typography.Text type={length > 0 ? 'secondary' : 'danger'}>
          {length > 0 ? '共 ' + length + ' 秒' : '时长无效'}
        </Typography.Text>
        {hasProductSheet !== false && (
          <Tooltip title="外景、人物口播或非主产品画面勾选后，本镜生成时不带入产品三视图设定图">
            <Checkbox
              checked={Boolean(shot.omitProductSheet)}
              disabled={disabled}
              aria-label={label + '不含主产品'}
              onChange={e => onOmitProductSheetChange(e.target.checked)}
            >
              不含主产品
            </Checkbox>
          </Tooltip>
        )}
        <Flex style={{ marginInlineStart: 'auto' }}>
          <Button
            type="link"
            size="small"
            aria-label={'大屏编辑' + label}
            icon={<ExpandOutlined />}
            disabled={disabled}
            onClick={() => onOpenEditor()}
          >
            大屏编辑
          </Button>
          <Tooltip title="从中间拆分为两镜">
            <Button
              size="small"
              type="text"
              icon={<ScissorOutlined />}
              aria-label={'拆分' + label}
              disabled={disabled || maxReached || length < 0.2}
              onClick={onSplit}
            />
          </Tooltip>
          <Popconfirm
            title={'删除' + label + '并合并时间？'}
            okText="删除"
            cancelText="取消"
            disabled={disabled || !canRemove}
            onConfirm={onRemove}
          >
            <Button
              size="small"
              type="text"
              danger
              aria-label={'删除' + label}
              icon={<DeleteOutlined />}
              disabled={disabled || !canRemove}
            />
          </Popconfirm>
        </Flex>
      </Flex>
      <Input.TextArea
        aria-label={label + '画面与运镜'}
        autoSize={{ minRows: 2, maxRows: 6 }}
        value={shot.visual}
        placeholder="画面与运镜，例如从全景缓慢推近产品铭牌"
        maxLength={VIDEO_MAX_SHOT_VISUAL}
        disabled={disabled}
        onChange={e => onVisualChange(e.target.value)}
      />
      {used.length > 0 && (
        <Flex gap={6} wrap>
          {used.map(item => {
            const file = references.find(img => img.id === item.imageId)
            return (
              <Button
                className={'shot-resource-pill is-' + (file ? item.kind : 'missing')}
                size="small"
                type="text"
                key={item.name}
                disabled={disabled}
                onClick={() => onOpenEditor(item.name)}
                title={file ? (item.fileName ?? '已关联参考图') : '文件失效，请重新关联'}
                icon={
                  file ? (
                    <img
                      width={20}
                      height={20}
                      style={{ objectFit: 'cover', borderRadius: 3 }}
                      alt=""
                      src={file.imageUrl}
                    />
                  ) : (
                    <PictureOutlined />
                  )
                }
              >
                {item.name}
              </Button>
            )
          })}
        </Flex>
      )}
    </div>
  )
}
