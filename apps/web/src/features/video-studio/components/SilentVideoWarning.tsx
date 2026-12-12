/**
 * @file 无声无字幕提醒
 * @description 剪辑输出没有可用音频和可见字幕时提示用户。
 */
import { Alert } from 'antd'
import { isSilentAndUncaptioned, SILENT_UNCAPTIONED_WARNING } from '../video-clips'

interface SilentVideoWarningProps {
  audio: boolean
  captionsEnabled: boolean
}

export function SilentVideoWarning({
  audio,
  captionsEnabled,
}: SilentVideoWarningProps): React.JSX.Element | null {
  if (!isSilentAndUncaptioned(audio, captionsEnabled)) return null
  return <Alert type="warning" showIcon title={SILENT_UNCAPTIONED_WARNING} />
}
