/**
 * @file 投放位置提示
 * @description 素材表单中所选投放位置的一行摘要（已填入的推荐规格），点“查看规格”在气泡中展开官方规格、创作习惯要点与画像资料核对日期，不挤占文案输入区。
 */
import { Alert, Button, Flex, Popover, Typography } from 'antd'
import type { PlacementTips } from '../publish-options'

function PlacementSpec({ tips }: { tips: PlacementTips }): React.JSX.Element {
  return (
    <div style={{ maxWidth: 380 }}>
      <Typography.Paragraph style={{ marginBottom: 4 }}>
        官方规格：{tips.officialSpec}
      </Typography.Paragraph>
      <ul style={{ margin: '4px 0 6px', paddingInlineStart: 18 }}>
        {tips.tips.map(tip => (
          <li key={tip}>{tip}</li>
        ))}
      </ul>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        画像资料核对于 {tips.verifiedAt}
      </Typography.Text>
    </div>
  )
}

export function PlacementTipsAlert({ tips }: { tips: PlacementTips }): React.JSX.Element {
  return (
    <Alert
      type="info"
      showIcon
      style={{ marginBottom: 16 }}
      title={
        <Flex justify="space-between" align="center" gap={8} wrap>
          <span>{tips.recommendation}</span>
          <Popover
            trigger="click"
            placement="bottomRight"
            title="投放位置规格"
            content={<PlacementSpec tips={tips} />}
          >
            <Button type="link" size="small" style={{ padding: 0, height: 'auto' }}>
              查看规格
            </Button>
          </Popover>
        </Flex>
      }
    />
  )
}
