/**
 * @file 外贸预设模式字段
 * @description 按内容方向选择外贸预设并展示说明。登记在同一表单内，交由外层表单处理联动。
 */
import {
  VIDEO_CONTENT_DIRECTIONS,
  VideoContentDirection,
  type VideoTradePresetId,
} from '@knowframe/shared'
import { Form, Segmented } from 'antd'
import { TradePresetInfo } from './TradePresetInfo'
import { TradePresetPicker } from './TradePresetPicker'

const DIRECTION_OPTIONS = VIDEO_CONTENT_DIRECTIONS.map(direction => ({
  value: direction.id,
  label: direction.label,
}))

export function TradeModeFields(): React.JSX.Element {
  const direction =
    Form.useWatch<VideoContentDirection | undefined>('contentDirection') ??
    VideoContentDirection.PRODUCT
  const presetId = Form.useWatch<VideoTradePresetId | undefined>('presetId')

  return (
    <>
      <Form.Item name="contentDirection" label="内容方向">
        <Segmented<VideoContentDirection> block options={DIRECTION_OPTIONS} />
      </Form.Item>
      <Form.Item name="presetId" label="内容预设">
        <TradePresetPicker direction={direction} />
      </Form.Item>
      <TradePresetInfo presetId={presetId} />
    </>
  )
}
