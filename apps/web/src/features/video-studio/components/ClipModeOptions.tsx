/**
 * @file 镜头生成方式选项
 * @description ComfyUI 镜头生成的“生成方式”（逐镜头拆分或整段一次生成）与“第一段引导方式”（参考图优先或首帧优先）单选及简要说明；没有上传首帧图时首帧优先不可选。
 */
import { VideoClipGuideMode, VideoClipSplitMode } from '@knowframe/shared'
import { Flex, Radio, Tooltip, Typography } from 'antd'
import {
  CLIP_GUIDE_MODE_META,
  CLIP_SPLIT_MODE_META,
  type ClipModeMeta,
  type ClipModes,
  effectiveGuideMode,
} from '../video-clips'

interface ClipModeOptionsProps {
  modes: ClipModes
  hasFirstFrame: boolean
  disabled: boolean
  onChange: (modes: ClipModes) => void
}

function ModeRow<T extends string>(props: {
  label: string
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
      <Flex gap={12} align="center" wrap>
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
                <Radio value={mode} disabled={Boolean(reason)}>
                  {meta[mode].label}
                </Radio>
              </Tooltip>
            )
          })}
        </Radio.Group>
      </Flex>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {meta[value].description}
      </Typography.Text>
    </Flex>
  )
}

export function ClipModeOptions({
  modes,
  hasFirstFrame,
  disabled,
  onChange,
}: ClipModeOptionsProps): React.JSX.Element {
  return (
    <Flex vertical gap={12}>
      <ModeRow<VideoClipSplitMode>
        label="生成方式"
        value={modes.splitMode}
        meta={CLIP_SPLIT_MODE_META}
        disabled={disabled}
        onChange={splitMode => onChange({ ...modes, splitMode })}
      />
      <ModeRow<VideoClipGuideMode>
        label="第一段引导方式"
        value={effectiveGuideMode(modes.guideMode, hasFirstFrame)}
        meta={CLIP_GUIDE_MODE_META}
        disabled={disabled}
        isDisabled={mode =>
          mode === VideoClipGuideMode.FIRST_FRAME && !hasFirstFrame
            ? '请先在上方“参考图与首帧”中上传首帧图'
            : undefined
        }
        onChange={guideMode => onChange({ ...modes, guideMode })}
      />
    </Flex>
  )
}
