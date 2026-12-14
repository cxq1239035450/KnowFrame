/**
 * @file 外贸脚本方向与预设
 * @description 将业务方向和可选预设并列展示。外层表单负责在方向改变时修正不再适用的预设。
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
      <div className="video-brief-pair">
        <Form.Item name="contentDirection" label="内容方向">
          <Segmented<VideoContentDirection> block options={DIRECTION_OPTIONS} />
        </Form.Item>
        <Form.Item name="presetId" label="内容预设">
          <TradePresetPicker direction={direction} />
        </Form.Item>
      </div>
      <TradePresetInfo presetId={presetId} />
    </>
  )
}
