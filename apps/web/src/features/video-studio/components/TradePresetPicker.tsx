/**
 * @file 外贸预设选择器
 * @description 外贸预设模式下按当前内容方向展示首屏快捷卡片（名称 + 用途，选中态使用主题色）与列出该方向全部预设的“更多预设”下拉框；作为受控组件放在 Form.Item 中使用，切换方向时的预设挑选由表单规则处理。
 */
import type { VideoContentDirection, VideoTradePresetId } from '@knowframe/shared'
import { Col, Flex, Row, Select, Typography, theme } from 'antd'
import { getDirectionPresets, getQuickPresets } from '../trade-preset-form'

interface TradePresetPickerProps {
  direction: VideoContentDirection
  value?: VideoTradePresetId
  onChange?: (value: VideoTradePresetId) => void
}

export function TradePresetPicker({
  direction,
  value,
  onChange,
}: TradePresetPickerProps): React.JSX.Element {
  const { token } = theme.useToken()
  const quick = getQuickPresets(direction)
  const options = getDirectionPresets(direction).map(preset => ({
    value: preset.id,
    label: preset.label,
  }))

  return (
    <Flex vertical gap={8}>
      <Row gutter={[8, 8]}>
        {quick.map(preset => {
          const selected = preset.id === value
          return (
            <Col span={12} key={preset.id}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onChange?.(preset.id)}
                style={{
                  width: '100%',
                  height: '100%',
                  padding: `${token.paddingXS}px ${token.paddingSM}px`,
                  textAlign: 'left',
                  cursor: 'pointer',
                  borderRadius: token.borderRadius,
                  border: `${token.lineWidth}px solid ${selected ? token.colorPrimary : token.colorBorder}`,
                  background: selected ? token.colorPrimaryBg : token.colorBgContainer,
                }}
              >
                <Typography.Text strong style={selected ? { color: token.colorPrimary } : {}}>
                  {preset.label}
                </Typography.Text>
                <Typography.Paragraph
                  type="secondary"
                  style={{ margin: 0, fontSize: token.fontSizeSM }}
                >
                  {preset.purpose}
                </Typography.Paragraph>
              </button>
            </Col>
          )
        })}
      </Row>
      <Flex gap={8} align="center">
        <Typography.Text type="secondary" style={{ flex: 'none' }}>
          更多预设
        </Typography.Text>
        <Select
          style={{ flex: 1, minWidth: 0 }}
          showSearch={{ optionFilterProp: 'label' }}
          value={value}
          options={options}
          onChange={onChange}
        />
      </Flex>
    </Flex>
  )
}
