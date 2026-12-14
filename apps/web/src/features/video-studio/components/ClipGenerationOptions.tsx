/**
 * @file 镜头生成设置与分段预览
 * @description 只负责镜头规格、生成方式、引导和原声，费用和重做范围在最终确认时按实际匹配结果展示。
 */
import type { VideoClipSegment, VideoShot } from '@knowframe/shared'
import { Alert, Flex, Select, Typography } from 'antd'
import {
  CLIP_MODEL_OPTIONS,
  CLIP_RESOLUTION_OPTIONS,
  type ClipModes,
  type ClipSpec,
  describeClipEngine,
} from '../video-clips'
import { ClipAudioSwitch } from './ClipAudioSwitch'
import { ClipModeOptions } from './ClipModeOptions'

interface Props {
  /** 视频生成服务是否已配置；undefined 表示仍在读取 */
  available: boolean | undefined
  disabled: boolean
  shots: VideoShot[]
  segments: VideoClipSegment[]
  spec: ClipSpec
  modes: ClipModes
  audio: boolean
  hasFirstFrame: boolean
  onSpecChange: (spec: ClipSpec) => void
  onModesChange: (modes: ClipModes) => void
  onAudioChange: (audio: boolean) => void
}

export function ClipGenerationOptions(props: Props): React.JSX.Element {
  const { available, spec, modes, audio, hasFirstFrame } = props
  const { onSpecChange, onModesChange, onAudioChange } = props
  const disabled = props.disabled || !available
  const notice = describeClipEngine(audio)
  return (
    <Flex vertical gap={12} style={{ marginBottom: 16 }}>
      <ClipModeOptions
        shots={props.shots}
        segments={props.segments}
        modes={modes}
        hasFirstFrame={hasFirstFrame}
        disabled={props.disabled}
        onChange={onModesChange}
      />
      <Typography.Text strong>生成参数</Typography.Text>
      <Flex gap={16} wrap align="center">
        <Flex gap={8} align="center">
          <Typography.Text>画质</Typography.Text>
          <Select
            aria-label="镜头画质"
            style={{ width: 150 }}
            value={spec.resolution}
            options={CLIP_RESOLUTION_OPTIONS}
            disabled={disabled}
            onChange={resolution => onSpecChange({ ...spec, resolution })}
          />
        </Flex>
        <Flex gap={8} align="center">
          <Typography.Text>模型</Typography.Text>
          <Select
            aria-label="镜头生成模型"
            style={{ width: 200 }}
            value={spec.model}
            options={CLIP_MODEL_OPTIONS}
            disabled={disabled}
            onChange={model => onSpecChange({ ...spec, model })}
          />
        </Flex>
      </Flex>
      <ClipAudioSwitch
        checked={audio}
        disabled={disabled}
        hint="更改声音后需按新设置生成素材。"
        onChange={onAudioChange}
      />
      {available === false ? (
        <Alert type="warning" showIcon title="生成服务暂不可用，可先调整分组并预览。" />
      ) : (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {notice.description}
        </Typography.Text>
      )}
    </Flex>
  )
}
