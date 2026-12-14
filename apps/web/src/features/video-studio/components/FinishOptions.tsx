/**
 * @file 生成与剪辑共用的本地包装选项
 * @description 展示后端实际配音能力，仅修改成片设置，不改动素材提示词或付费计划。
 */
import type { VideoFinish } from '@knowframe/shared'
import { Checkbox, Flex, Typography } from 'antd'
import { useVideoStudioMeta } from '../api/video-studio.api'

interface Props {
  value: VideoFinish
  disabled: boolean
  onChange: (value: VideoFinish) => void
}
export function FinishOptions({ value, disabled, onChange }: Props): React.JSX.Element {
  const { data } = useVideoStudioMeta()
  return (
    <Flex vertical gap={5}>
      <Flex gap={12} align="center" wrap>
        <Typography.Text strong>本地包装</Typography.Text>
        <Checkbox
          checked={!!value.titleCard}
          disabled={disabled}
          onChange={e => onChange({ ...value, titleCard: e.target.checked })}
        >
          叠加片头标题
        </Checkbox>
        <Checkbox
          checked={!!value.music}
          disabled={disabled}
          onChange={e => onChange({ ...value, music: e.target.checked })}
        >
          轻音乐
        </Checkbox>
        <Checkbox
          checked={!!value.narration}
          disabled={disabled || (!data?.narrationAvailable && !value.narration)}
          onChange={e => onChange({ ...value, narration: e.target.checked })}
        >
          中文旁白
        </Checkbox>
      </Flex>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {data?.narrationAvailable
          ? '旁白按字幕时间朗读，关闭字幕显示仍会配音。'
          : '中文旁白需服务端启用 Windows 中文语音（TTS_PROVIDER=sapi）。'}
        包装仅在合成后可见，不增加成片时长。
      </Typography.Text>
    </Flex>
  )
}
