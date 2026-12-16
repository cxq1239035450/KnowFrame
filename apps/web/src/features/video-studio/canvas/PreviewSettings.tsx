/**
 * @file 简单合成摘要
 * @description 只读显示当前所选镜头和上次保存的字幕、配乐及声音设置，不在生成工作台内更改剪辑。
 */
import {
  AudioOutlined,
  CustomerServiceOutlined,
  FontSizeOutlined,
  SoundOutlined,
} from '@ant-design/icons'
import type { VideoGeneration } from '@knowframe/shared'
import { captionSettingLabel, clipAudioLabel, musicSettingLabel } from './preview-column'

interface Props {
  generation: VideoGeneration
  keepAudio?: boolean
}

export function PreviewSettings({ generation, keepAudio }: Props): React.JSX.Element {
  const rows = [
    {
      icon: <SoundOutlined />,
      label: '原生环境声',
      value:
        keepAudio === undefined ? clipAudioLabel(generation) : keepAudio ? '开启保留' : '已关闭',
    },
    { icon: <FontSizeOutlined />, label: '字幕位置', value: captionSettingLabel(generation) },
    {
      icon: <CustomerServiceOutlined />,
      label: '背景音乐',
      value: musicSettingLabel(generation.edit?.finish),
    },
  ]
  if (generation.edit?.finish?.narration)
    rows.push({ icon: <AudioOutlined />, label: '旁白', value: '保留配音' })
  return (
    <dl className="kf-preview-settings">
      {rows.map(row => (
        <div key={row.label} className="kf-preview-settings__row">
          <dt>
            {row.icon}
            {row.label}
          </dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  )
}
