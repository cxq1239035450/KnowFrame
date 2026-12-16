/**
 * @file 生成与剪辑共用的本地包装选项
 * @description 展示后端实际配音能力，修改片头标题、配乐（不加、自动生成或从音乐库选择）与旁白等成片设置，不改动素材提示词或付费计划。选择音乐库时才加载曲目列表。
 */
import type { VideoFinish } from '@knowframe/shared'
import { Checkbox, Flex, Select, Typography } from 'antd'
import { useState } from 'react'
import { useVideoStudioMeta } from '../api/video-studio.api'
import {
  FINISH_MUSIC_MODE_OPTIONS,
  type FinishMusicMode,
  musicModeOf,
  withLibraryTrack,
  withMusicMode,
} from '../finish-music'
import { MusicTrackPicker } from './MusicTrackPicker'

interface Props {
  value: VideoFinish
  disabled: boolean
  onChange: (value: VideoFinish) => void
}
export function FinishOptions({ value, disabled, onChange }: Props): React.JSX.Element {
  const { data } = useVideoStudioMeta()
  // 选了“从音乐库选择”但还没选曲目时，包装选项保持原样，只在界面上进入选曲状态
  const [choosingTrack, setChoosingTrack] = useState(false)
  const mode: FinishMusicMode = choosingTrack ? 'library' : musicModeOf(value)

  const changeMode = (next: FinishMusicMode): void => {
    if (next === 'library') {
      setChoosingTrack(true)
      return
    }
    setChoosingTrack(false)
    onChange(withMusicMode(value, next))
  }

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
          checked={!!value.narration}
          disabled={disabled || (!data?.narrationAvailable && !value.narration)}
          onChange={e => onChange({ ...value, narration: e.target.checked })}
        >
          中文旁白
        </Checkbox>
        <Flex gap={6} align="center">
          <Typography.Text>配乐</Typography.Text>
          <Select
            size="small"
            style={{ width: 140 }}
            disabled={disabled}
            value={mode}
            options={FINISH_MUSIC_MODE_OPTIONS}
            onChange={changeMode}
          />
        </Flex>
      </Flex>
      {mode === 'library' && (
        <MusicTrackPicker
          value={value.musicAssetId}
          disabled={disabled}
          onChange={assetId => {
            setChoosingTrack(false)
            onChange(withLibraryTrack(value, assetId))
          }}
        />
      )}
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {data?.narrationAvailable
          ? '旁白按字幕时间朗读，关闭字幕显示仍会配音，朗读时配乐自动压低。'
          : '中文旁白需服务端启用 Windows 中文语音（TTS_PROVIDER=sapi）。'}
        包装仅在合成后可见，不增加成片时长。
      </Typography.Text>
    </Flex>
  )
}
