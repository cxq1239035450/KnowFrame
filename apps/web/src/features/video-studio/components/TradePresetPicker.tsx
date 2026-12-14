/**
 * @file 外贸脚本预设选择器
 * @description 按方向展示全部预设并突出常用选项。可按名称、用途或素材搜索，选择前即可查看用途、时长与实拍要求。
 */
import type { VideoContentDirection, VideoTradePresetId } from '@knowframe/shared'
import { Flex, Select, Typography } from 'antd'
import { getDirectionPresets } from '../trade-preset-form'

interface TradePresetPickerProps {
  direction: VideoContentDirection
  value?: VideoTradePresetId
  onChange?: (value: VideoTradePresetId) => void
  id?: string
}

export function TradePresetPicker({
  direction,
  value,
  onChange,
  id,
}: TradePresetPickerProps): React.JSX.Element {
  const options = getDirectionPresets(direction)
    .sort((a, b) => Number(b.quick) - Number(a.quick))
    .map(preset => ({
      value: preset.id,
      label: preset.label,
      search: [preset.label, preset.purpose, preset.materials].join(' '),
      preset,
    }))

  return (
    <Select
      id={id}
      aria-label="内容预设"
      showSearch={{ optionFilterProp: 'search' }}
      placeholder="按用途搜索预设"
      notFoundContent="没有匹配的预设，请更换关键词"
      value={value}
      options={options}
      onChange={onChange}
      virtual={false}
      popupMatchSelectWidth={false}
      classNames={{ popup: { root: 'video-brief-presets' } }}
      listHeight={340}
      optionRender={({ data: { preset } }) => (
        <div className="video-brief-option">
          <Flex align="center" gap={8} wrap>
            <strong>{preset.label}</strong>
            {preset.requiresLiveEvidence && (
              <Typography.Text type="warning">需实拍</Typography.Text>
            )}
            <Typography.Text type="secondary">{preset.durationRange.join('–')} 秒</Typography.Text>
          </Flex>
          <Typography.Text type="secondary">{preset.purpose}</Typography.Text>
        </div>
      )}
    />
  )
}
