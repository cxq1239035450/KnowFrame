/**
 * @file Agent 执行尝试卡片
 * @description 每次尝试独立展示引擎、耗时、接入策略、错误和引用版本。只显示接口返回的摘要，不展示输入输出原文。
 */
import type { AgentCallAttempt } from '@knowframe/shared'
import { Card, Descriptions, Flex, Tag, Typography } from 'antd'
import { Link } from 'react-router'
import { knowledgeEntryUrl } from '@/lib/flow-links'
import { formatDateTime } from '@/lib/format'
import { formatDuration, statusTags } from '../agent-call'

export function AgentCallAttemptCard({
  attempt,
}: {
  attempt: AgentCallAttempt
}): React.JSX.Element {
  const status = statusTags[attempt.status]
  return (
    <Card
      size="small"
      title={
        <Flex align="center" gap={8}>
          第 {attempt.attempt} 次<Tag color={status.color}>{status.label}</Tag>
        </Flex>
      }
      extra={formatDuration(attempt.durationMs)}
    >
      <Flex vertical gap={12}>
        {attempt.errorKind && (
          <Typography.Text type="danger">
            {attempt.errorKind}
            {attempt.retryable !== null && (attempt.retryable ? '（可重试）' : '（不可重试）')}
          </Typography.Text>
        )}
        <Descriptions size="small" column={{ xs: 1, sm: 2 }}>
          <Descriptions.Item label="开始">{formatDateTime(attempt.startedAt)}</Descriptions.Item>
          <Descriptions.Item label="结束">{formatDateTime(attempt.finishedAt)}</Descriptions.Item>
          <Descriptions.Item label="服务">{attempt.provider}</Descriptions.Item>
          <Descriptions.Item label="引擎">{attempt.engine}</Descriptions.Item>
          <Descriptions.Item label="接入策略版本">{attempt.policyVersion}</Descriptions.Item>
          {attempt.revision !== undefined && (
            <Descriptions.Item label="业务版本">{attempt.revision}</Descriptions.Item>
          )}
          {attempt.reused !== null && (
            <Descriptions.Item label="复用结果">{attempt.reused ? '是' : '否'}</Descriptions.Item>
          )}
        </Descriptions>
        {attempt.references.length > 0 && (
          <Flex vertical gap={4}>
            <Typography.Text strong>引用知识</Typography.Text>
            {attempt.references.map(ref => (
              <Flex key={ref.entryId + ':' + ref.version} gap={8} wrap>
                <Link to={knowledgeEntryUrl(ref.entryId)}>{ref.entryId}</Link>
                <Typography.Text type="secondary">引用版本 v{ref.version}</Typography.Text>
              </Flex>
            ))}
          </Flex>
        )}
        <details>
          <summary style={{ cursor: 'pointer' }}>查看哈希值</summary>
          <Descriptions size="small" column={1}>
            {Object.entries({
              输入: attempt.inputHash,
              输出: attempt.outputHash,
              提示词: attempt.promptHash,
              执行: attempt.runHash,
            }).map(
              ([label, hash]) =>
                hash && (
                  <Descriptions.Item key={label} label={label}>
                    <Typography.Text copyable>{hash}</Typography.Text>
                  </Descriptions.Item>
                ),
            )}
          </Descriptions>
        </details>
      </Flex>
    </Card>
  )
}
