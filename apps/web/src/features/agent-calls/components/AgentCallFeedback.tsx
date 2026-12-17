/**
 * @file Agent 业务反馈
 * @description 逐条展示产出、审核、采纳等反馈及其关联对象，保留零分和零计数，避免把缺少反馈误读为拒绝。
 */
import type { AgentFeedback } from '@knowframe/shared'
import { Card, Flex, Tag, Typography } from 'antd'
import { formatDateTime } from '@/lib/format'
import { feedbackNames, formatMetric } from '../agent-call'

export function AgentCallFeedback({ items }: { items: AgentFeedback[] }): React.JSX.Element {
  return (
    <Card size="small" title={`业务反馈（${items.length}）`}>
      <Flex vertical gap={14}>
        {!items.length && <Typography.Text type="secondary">暂无业务反馈</Typography.Text>}
        {items.map((item, index) => (
          <Flex key={index} vertical gap={4}>
            <Flex gap={8} align="center" wrap>
              <Tag color="blue">{feedbackNames[item.kind]}</Tag>
              {item.revision !== undefined && (
                <Typography.Text>版本 / 轮次 {item.revision}</Typography.Text>
              )}
              {item.score !== undefined && (
                <Typography.Text strong>评分 {item.score}</Typography.Text>
              )}
              <Typography.Text type="secondary">{formatDateTime(item.createdAt)}</Typography.Text>
            </Flex>
            {item.metrics && (
              <Typography.Text>
                {Object.entries(item.metrics)
                  .map(([key, value]) => formatMetric(key, value))
                  .join(' · ')}
              </Typography.Text>
            )}
            {item.artifactId && (
              <Typography.Text type="secondary" copyable={{ text: item.artifactId }}>
                关联 ID {item.artifactId}
              </Typography.Text>
            )}
            {item.fingerprint && (
              <Typography.Text
                type="secondary"
                title={item.fingerprint}
                copyable={{ text: item.fingerprint }}
              >
                指纹 {item.fingerprint.slice(0, 12)}…
              </Typography.Text>
            )}
          </Flex>
        ))}
      </Flex>
    </Card>
  )
}
