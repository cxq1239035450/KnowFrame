/**
 * @file Agent 调用详情抽屉
 * @description 按调用 ID 加载业务归属、历次尝试和反馈，允许跳转上级调用和复制业务编号。
 */
import { ReloadOutlined } from '@ant-design/icons'
import type { AgentCallDetail } from '@knowframe/shared'
import { Button, Descriptions, Drawer, Flex, Spin, Tag, Typography } from 'antd'
import { operationNames, statusTags } from '../agent-call'
import { useAgentCall } from '../api/agent-calls.api'
import { AgentCallAttemptCard } from './AgentCallAttemptCard'
import { AgentCallError } from './AgentCallError'
import { AgentCallFeedback } from './AgentCallFeedback'

interface AgentCallDrawerProps {
  id?: string
  onOpen: (id?: string) => void
}

export function AgentCallDetails({
  call,
  onOpen,
}: {
  call: AgentCallDetail
  onOpen: (id: string) => void
}): React.JSX.Element {
  const parent = call.parentId
  const status = statusTags[call.status]
  return (
    <Flex vertical gap={16} style={{ overflowWrap: 'anywhere' }}>
      <Flex gap={8} wrap align="center">
        <Typography.Text strong>{operationNames[call.operation]}</Typography.Text>
        <Tag color={status.color}>{status.label}</Tag>
      </Flex>
      <Descriptions column={1} size="small">
        <Descriptions.Item label="调用 ID">
          <Typography.Text copyable>{call.id}</Typography.Text>
        </Descriptions.Item>
        <Descriptions.Item label="业务 ID">
          {call.subjectId ? <Typography.Text copyable>{call.subjectId}</Typography.Text> : '未关联'}
        </Descriptions.Item>
        {parent && (
          <Descriptions.Item label="上级调用">
            <Flex gap={6} align="center" wrap>
              <Typography.Text copyable>{parent}</Typography.Text>
              <Button size="small" onClick={() => onOpen(parent)}>
                查看上级
              </Button>
            </Flex>
          </Descriptions.Item>
        )}
      </Descriptions>
      <AgentCallFeedback items={call.feedback} />
      <Typography.Text strong>执行尝试（{call.attemptCount}）</Typography.Text>
      {[...call.attempts]
        .sort((a, b) => b.attempt - a.attempt)
        .map(attempt => (
          <AgentCallAttemptCard key={attempt.attempt} attempt={attempt} />
        ))}
    </Flex>
  )
}

export function AgentCallDrawer({ id, onOpen }: AgentCallDrawerProps): React.JSX.Element {
  const { data, error, isFetching, refetch } = useAgentCall(id)
  return (
    <Drawer
      title="调用详情"
      open={Boolean(id)}
      onClose={() => onOpen()}
      size={680}
      destroyOnHidden
      extra={
        <Button icon={<ReloadOutlined />} loading={isFetching} onClick={() => void refetch()}>
          刷新
        </Button>
      }
    >
      {error ? (
        <AgentCallError error={error} onRetry={refetch} />
      ) : data ? (
        <AgentCallDetails key={id} call={data} onOpen={onOpen} />
      ) : (
        <Spin aria-label="加载调用详情" />
      )}
    </Drawer>
  )
}
