/**
 * @file 镜头生成选项与进度
 * @description 选择模型、生成方式、引导方式与素材原声，展示生成进度和付费重做选项。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { Alert, Flex, Select, Skeleton, Typography } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useVideoClips } from '../api/video-studio.api'
import {
  CLIP_MODEL_OPTIONS,
  CLIP_RESOLUTION_OPTIONS,
  type ClipModes,
  type ClipSpec,
  describeClipEngine,
} from '../video-clips'
import { ClipAudioSwitch } from './ClipAudioSwitch'
import { ClipModeOptions } from './ClipModeOptions'
import { ClipProgressTable } from './ClipProgressTable'

interface Props {
  generation: VideoGeneration
  /** 视频生成服务是否已配置；undefined 表示仍在读取 */
  available: boolean | undefined
  disabled: boolean
  reviewed: boolean
  selected: string[]
  spec: ClipSpec
  modes: ClipModes
  audio: boolean
  hasFirstFrame: boolean
  onSpecChange: (spec: ClipSpec) => void
  onModesChange: (modes: ClipModes) => void
  onAudioChange: (audio: boolean) => void
  onSelectionChange: (ids: string[]) => void
}

export function ClipGenerationOptions(props: Props): React.JSX.Element {
  const { generation, available, selected, spec, modes, audio, hasFirstFrame } = props
  const { onSelectionChange, onSpecChange, onModesChange, onAudioChange } = props
  const disabled = props.disabled || !available
  const { data, isLoading, error } = useVideoClips(
    generation.id,
    generation.running,
    generation.attempt,
  )
  const notice = describeClipEngine(audio)
  return (
    <Flex vertical gap={12} style={{ marginBottom: 16 }}>
      <Typography.Text strong>镜头生成</Typography.Text>
      {available === false && (
        <Alert
          type="warning"
          showIcon
          title="视频生成服务未配置"
          description="生成视频需要服务端配置 ComfyUI 视频生成服务（HappyWan 图生视频），配置后刷新页面即可生成。"
        />
      )}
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
      <ClipModeOptions
        modes={modes}
        hasFirstFrame={hasFirstFrame}
        disabled={disabled}
        onChange={onModesChange}
      />
      <ClipAudioSwitch
        checked={audio}
        disabled={disabled}
        hint="开启后镜头素材带有与画面匹配的环境音和动作声音。关闭时生成静音素材。更改后会按新设置生成新素材。"
        onChange={onAudioChange}
      />
      <Alert type="info" showIcon title={notice.title} description={notice.description} />
      {error && (
        <Alert type="error" showIcon title={`读取镜头进度失败：${getErrorMessage(error)}`} />
      )}
      {isLoading ? (
        <Skeleton active paragraph={{ rows: 2 }} />
      ) : data?.length ? (
        <ClipProgressTable
          clips={data}
          selected={selected}
          selectionDisabled={disabled || !props.reviewed}
          onSelectionChange={onSelectionChange}
        />
      ) : null}
    </Flex>
  )
}
