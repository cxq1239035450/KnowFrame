/**
 * @file 投放位置提示
 * @description 展示所选投放位置的推荐规格、官方规格、创作习惯要点与画像资料核对日期。
 */
import { Alert, Typography } from 'antd'
import type { PlacementTips } from '../publish-options'

export function PlacementTipsAlert({ tips }: { tips: PlacementTips }): React.JSX.Element {
  return (
    <Alert
      type="info"
      style={{ marginBottom: 16 }}
      title={tips.recommendation}
      description={
        <>
          <Typography.Paragraph style={{ marginBottom: 4 }}>
            官方规格：{tips.officialSpec}
          </Typography.Paragraph>
          <ul style={{ margin: '4px 0 6px', paddingInlineStart: 18 }}>
            {tips.tips.map(tip => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
          <Typography.Text type="secondary">画像资料核对于 {tips.verifiedAt}</Typography.Text>
        </>
      }
    />
  )
}
