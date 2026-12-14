/**
 * @file 外贸预设说明
 * @description 就地预览脚本结构、最低素材和时长范围，实拍要求始终可见。
 */
import { findVideoTradePreset, type VideoTradePresetId } from '@knowframe/shared'
import { Alert, Typography } from 'antd'

export function TradePresetInfo({
  presetId,
}: {
  presetId: VideoTradePresetId | undefined
}): React.JSX.Element | null {
  const preset = presetId ? findVideoTradePreset(presetId) : undefined
  if (!preset) return null

  return (
    <div className="video-brief-outline" aria-live="polite">
      <div>{preset.structure.join(' → ')}</div>
      <Typography.Text type="secondary">
        建议 {preset.durationRange.join('–')} 秒 · 准备{preset.materials}
      </Typography.Text>
      {preset.requiresLiveEvidence && (
        <Alert
          type="warning"
          showIcon
          title="需要实拍素材。AI 画面仅供示意，不能证明企业实际能力。"
        />
      )}
    </div>
  )
}
