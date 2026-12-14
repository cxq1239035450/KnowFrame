/**
 * @file 镜头生成方式选项
 * @description 选择智能分组、逐镜或整段模式，实时预览分段范围。首帧优先仅可在有首帧图时使用。
 */
import {
  VIDEO_SEGMENT_MAX_SEC,
  VideoClipGuideMode,
  VideoClipSplitMode,
  type VideoClipSegment,
  type VideoShot,
} from '@knowframe/shared'
import { Flex, Radio, Tooltip, Typography } from 'antd'
import { firstFrameNotice } from '../clip-segments'
import { ClipSegmentPreview } from './ClipSegmentPreview'
import {
  CLIP_GUIDE_MODE_META,
  CLIP_SPLIT_MODE_META,
  type ClipModeMeta,
  type ClipModes,
  effectiveGuideMode,
} from '../video-clips'

interface ClipModeOptionsProps {
  shots: VideoShot[]
  segments: VideoClipSegment[]
  modes: ClipModes
  hasFirstFrame: boolean
  disabled: boolean
  onChange: (modes: ClipModes) => void
}

function ModeRow<T extends string>(props: {
  label: string
  description?: string
  value: T
  meta: Record<T, ClipModeMeta>
  disabled: boolean
  isDisabled?: (mode: T) => string | undefined
  onChange: (mode: T) => void
}): React.JSX.Element {
  const { label, value, meta, disabled, isDisabled, onChange } = props
  const modes = Object.keys(meta) as T[]
  return (
    <Flex vertical gap={4}>
      <Flex vertical gap={6}>
        <Typography.Text>{label}</Typography.Text>
        <Radio.Group
          aria-label={label}
          value={value}
          disabled={disabled}
          onChange={event => onChange(event.target.value as T)}
        >
          {modes.map(mode => {
            const reason = isDisabled?.(mode)
            return (
              <Tooltip key={mode} title={reason}>
                <Radio value={mode} disabled={disabled || !!reason}>
                  {meta[mode].label}
                </Radio>
              </Tooltip>
            )
          })}
        </Radio.Group>
      </Flex>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {props.description ?? meta[value].description}
      </Typography.Text>
    </Flex>
  )
}

export function ClipModeOptions({
  shots,
  segments,
  modes,
  hasFirstFrame,
  disabled,
  onChange,
}: ClipModeOptionsProps): React.JSX.Element {
  const first = segments[0]
  const guide = effectiveGuideMode(modes.guideMode, hasFirstFrame)
  return (
    <Flex vertical gap={12}>
      <ModeRow<VideoClipSplitMode>
        label="生成方式"
        value={modes.splitMode}
        meta={CLIP_SPLIT_MODE_META}
        isDisabled={mode =>
          mode === VideoClipSplitMode.SINGLE && (shots.at(-1)?.endSec ?? 0) > VIDEO_SEGMENT_MAX_SEC
            ? '单段最长 45 秒，长片请使用智能分组或逐镜生成'
            : undefined
        }
        disabled={disabled}
        onChange={splitMode => onChange({ ...modes, splitMode })}
      />
      <ClipSegmentPreview shots={shots} segments={segments} mode={modes.splitMode} />
      <ModeRow<VideoClipGuideMode>
        label="第一段引导方式"
        value={guide}
        description={
          guide === VideoClipGuideMode.FIRST_FRAME && first
            ? firstFrameNotice(first) +
              (segments.length > 1
                ? shots.some(shot => shot.entryGuide)
                  ? '后续各段按片段衔接设置执行。'
                  : '后续各段仍使用设定图和参考图。'
                : '')
            : !hasFirstFrame
              ? '默认使用设定图与参考图。想指定开场画面，请在素材准备中上传首帧图。'
              : undefined
        }
        meta={CLIP_GUIDE_MODE_META}
        disabled={disabled}
        isDisabled={mode =>
          mode === VideoClipGuideMode.FIRST_FRAME && !hasFirstFrame
            ? '请在“素材准备”上传首帧图'
            : undefined
        }
        onChange={guideMode => onChange({ ...modes, guideMode })}
      />
    </Flex>
  )
}
