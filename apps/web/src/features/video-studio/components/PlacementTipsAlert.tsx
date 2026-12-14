/**
 * @file 平台投放建议
 * @description 按需展示当前平台的推荐规格、创作习惯与资料核对日期，手动调整规格后不再暗示已应用推荐值。
 */
import { InfoCircleOutlined } from '@ant-design/icons'
import { findPublishPlacement } from '@knowframe/shared'
import { Button, Popover, Typography } from 'antd'
import { getPlacementTips } from '../publish-options'

export function PlacementTipsAlert({ placement }: { placement: string }): React.JSX.Element | null {
  const tips = getPlacementTips(placement)
  const spec = findPublishPlacement(placement)?.recommended
  if (!tips || !spec) return null
  return (
    <Popover
      trigger="click"
      placement="bottomRight"
      title={`平台建议 · ${spec.durationSec} 秒 · ${spec.aspectRatio}`}
      content={
        <div className="video-brief-placement">
          <Typography.Paragraph>{tips.officialSpec}</Typography.Paragraph>
          <ul>
            {tips.tips.map(tip => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
          <Typography.Text type="secondary">资料核对于 {tips.verifiedAt}</Typography.Text>
        </div>
      }
    >
      <Button type="link" size="small" icon={<InfoCircleOutlined />}>
        平台建议
      </Button>
    </Popover>
  )
}
