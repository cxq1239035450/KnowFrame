/**
 * @file 创作表单的视频生成方式
 * @description 在提交脚本任务前选择引导方式（参考图保持一致 / 首帧起拍）、分段生成方式、原生声音与可选模型；脚本按这些设置安排第一镜与分段。首帧起拍时展示必填的首帧图上传，首帧图与产品原图分开上传。
 */
import { VIDEO_SEGMENT_MAX_SEC, VideoClipGuideMode, VideoClipSplitMode } from '@knowframe/shared'
import { Card, Flex, Form, Radio, Select, Typography } from 'antd'
import { useVideoStudioMeta } from '../api/video-studio.api'
import { INITIAL_GENERATION_VALUES } from '../generation-form'
import type { PreparedImageState } from '../hooks/usePreparedImage'
import {
  CLIP_GUIDE_MODE_META,
  CLIP_MODEL_LABELS,
  CLIP_MODEL_OPTIONS,
  CLIP_SPLIT_MODE_META,
} from '../video-clips'
import { ClipAudioSwitch } from './ClipAudioSwitch'
import { ImagePicker } from './ImagePicker'

const GUIDE_OPTIONS = Object.values(VideoClipGuideMode).map(value => ({
  value,
  label: CLIP_GUIDE_MODE_META[value].label,
}))

const SPLIT_OPTIONS = Object.values(VideoClipSplitMode).map(value => ({
  value,
  label: CLIP_SPLIT_MODE_META[value].label,
}))

const FIRST_FRAME_COPY = {
  name: '首帧图',
  hint: '视频的第一帧画面，单张 JPG、PNG 或 WebP。第 1 段只使用这张图，不用三视图与参考图。',
}

interface Props {
  firstFrame: PreparedImageState
  missingFirstFrame: boolean
  disabled: boolean
}

export function ClipStartFields({
  firstFrame,
  missingFirstFrame,
  disabled,
}: Props): React.JSX.Element {
  const guide =
    Form.useWatch<VideoClipGuideMode>('clipGuideMode') ?? INITIAL_GENERATION_VALUES.clipGuideMode
  const split =
    Form.useWatch<VideoClipSplitMode>('clipSplitMode') ?? INITIAL_GENERATION_VALUES.clipSplitMode
  const defaultModel = useVideoStudioMeta().data?.clipEngine?.defaultModel
  return (
    <Card
      size="small"
      title="视频生成方式"
      extra={
        <Typography.Text className="video-brief-note" type="secondary">
          写脚本前确定，脚本按它安排第一镜与分段
        </Typography.Text>
      }
    >
      <Form.Item
        name="clipGuideMode"
        label="引导方式"
        extra={CLIP_GUIDE_MODE_META[guide].description}
      >
        <Radio.Group options={GUIDE_OPTIONS} optionType="button" aria-label="引导方式" />
      </Form.Item>
      {guide === VideoClipGuideMode.FIRST_FRAME && (
        <Form.Item
          label="首帧图"
          required
          validateStatus={missingFirstFrame ? 'warning' : undefined}
          help={
            missingFirstFrame ? '首帧起拍需要上传首帧图，它与上方的产品原图分开使用。' : undefined
          }
        >
          <ImagePicker
            state={firstFrame}
            missing={false}
            disabled={disabled}
            copy={FIRST_FRAME_COPY}
          />
        </Form.Item>
      )}
      <Flex gap={16} wrap className="video-brief-pair">
        <Form.Item
          name="clipSplitMode"
          label="生成方式"
          dependencies={['durationSec']}
          extra={CLIP_SPLIT_MODE_META[split].description}
          rules={[
            ({ getFieldValue }) => ({
              validator: (_, value) =>
                value === VideoClipSplitMode.SINGLE &&
                Number(getFieldValue('durationSec')) > VIDEO_SEGMENT_MAX_SEC
                  ? Promise.reject(
                      new Error(
                        `整段一次生成最长 ${VIDEO_SEGMENT_MAX_SEC} 秒，长片请使用智能分组或逐镜头`,
                      ),
                    )
                  : Promise.resolve(),
            }),
          ]}
        >
          <Select options={SPLIT_OPTIONS} aria-label="生成方式" />
        </Form.Item>
        <Form.Item name="clipModel" label="模型（可选）">
          <Select
            allowClear
            aria-label="镜头生成模型"
            options={CLIP_MODEL_OPTIONS}
            placeholder={
              defaultModel ? `默认：${CLIP_MODEL_LABELS[defaultModel]}` : '默认使用服务端设置'
            }
          />
        </Form.Item>
      </Flex>
      <Form.Item name="clipAudio" valuePropName="checked" noStyle>
        <ClipAudioSwitch
          disabled={disabled}
          hint="默认生成环境声和动作声。旁白与配乐可在剪辑时添加。"
        />
      </Form.Item>
    </Card>
  )
}
