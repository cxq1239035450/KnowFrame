/**
 * @file 外贸预设说明
 * @description 展示所选外贸预设的用途、固定结构、最低素材与建议成片时长；需要真实实拍证据的预设额外提示 AI 画面只能作为示意，不能冒充公司实际能力。只读展示，不改动表单。
 */
import { findVideoTradePreset, type VideoTradePresetId } from '@knowframe/shared'
import { Alert, Descriptions, Flex } from 'antd'

export function TradePresetInfo({
  presetId,
}: {
  presetId: VideoTradePresetId | undefined
}): React.JSX.Element | null {
  const preset = presetId ? findVideoTradePreset(presetId) : undefined
  if (!preset) return null
  const [min, max] = preset.durationRange

  return (
    <Flex vertical gap={8} style={{ marginBottom: 16 }}>
      <Descriptions size="small" column={1} bordered styles={{ label: { width: 88 } }}>
        <Descriptions.Item label="用途">{preset.purpose}</Descriptions.Item>
        <Descriptions.Item label="固定结构">{preset.structure.join(' → ')}</Descriptions.Item>
        <Descriptions.Item label="最低素材">{preset.materials}</Descriptions.Item>
        <Descriptions.Item label="建议时长">
          {min}–{max} 秒
        </Descriptions.Item>
      </Descriptions>
      {preset.requiresLiveEvidence && (
        <Alert
          type="warning"
          showIcon
          title="该预设需要真实的车间/检测/出货/案例实拍；当前 AI 生成画面只能作为示意，不能冒充公司实际能力（脚本会标注【需实拍素材】）"
        />
      )}
    </Flex>
  )
}
