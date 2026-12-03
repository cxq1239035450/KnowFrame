/**
 * @file 任务详情页
 * @description 组合任务进度、执行计划、成片交付物、审核表单与审核记录；任务推进中时自动刷新。
 */
import { TaskStatus } from '@knowframe/shared'
import { Alert, Breadcrumb, Card, Descriptions, Flex, Result, Spin, Steps, Tag, Typography } from 'antd'
import { Link, useParams } from 'react-router'
import { useTask } from '@/features/tasks/api/tasks.api'
import { ReviewForm } from '@/features/tasks/components/ReviewForm'
import { ReviewHistory } from '@/features/tasks/components/ReviewHistory'
import { TaskStatusTag } from '@/features/tasks/components/TaskStatusTag'
import { FLOW_STEPS, getFlowProgress } from '@/features/tasks/task-status'
import { VideoDeliverablePanel } from '@/features/video/components/VideoDeliverablePanel'
import { formatDateTime } from '@/lib/format'
import { ApiError, getErrorMessage } from '@/lib/request'

export function TaskDetailPage(): React.JSX.Element {
  const { id = '' } = useParams()
  const { data: task, isLoading, error } = useTask(id)

  if (isLoading) return <Spin size="large" />
  if (error || !task) {
    const notFound = error instanceof ApiError && (error.status === 404 || error.status === 400)
    return <Result status={notFound ? '404' : 'error'} title={notFound ? '任务不存在' : getErrorMessage(error)} extra={<Link to="/tasks">返回任务列表</Link>} />
  }

  const progress = getFlowProgress(task.status)

  return (
    <Flex vertical gap={16}>
      <Breadcrumb items={[{ title: <Link to="/tasks">任务编排</Link> }, { title: task.title }]} />
      <Flex align="center" gap={12}>
        <Typography.Title level={3} style={{ margin: 0 }}>
          {task.title}
        </Typography.Title>
        <TaskStatusTag status={task.status} />
      </Flex>

      <Card size="small">
        <Steps current={progress.current} status={progress.status} items={FLOW_STEPS.map(title => ({ title }))} />
      </Card>

      {task.failureReason && (
        <Alert
          type={task.status === TaskStatus.NEEDS_MANUAL ? 'warning' : 'error'}
          showIcon
          message={task.status === TaskStatus.NEEDS_MANUAL ? '已转人工处理' : '任务失败'}
          description={task.failureReason}
        />
      )}

      <Card title="需求" size="small">
        <Descriptions column={2} size="small">
          <Descriptions.Item label="关键词">
            {task.keywords.map(keyword => (
              <Tag key={keyword}>{keyword}</Tag>
            ))}
          </Descriptions.Item>
          <Descriptions.Item label="返工轮数">{task.reworkRound}</Descriptions.Item>
          <Descriptions.Item label="创建时间">{formatDateTime(task.createdAt)}</Descriptions.Item>
          <Descriptions.Item label="更新时间">{formatDateTime(task.updatedAt)}</Descriptions.Item>
          <Descriptions.Item label="需求描述" span={2}>
            <span className="pre-wrap">{task.requirement}</span>
          </Descriptions.Item>
          <Descriptions.Item label="执行计划" span={2}>
            <ol style={{ margin: 0, paddingInlineStart: 20 }}>
              {task.plan.map(step => (
                <li key={`${step.type}-${step.description}`}>{step.description}</li>
              ))}
            </ol>
          </Descriptions.Item>
        </Descriptions>
      </Card>

      {task.status === TaskStatus.REVIEWING && <ReviewForm task={task} />}

      {task.deliverable ? (
        <VideoDeliverablePanel deliverable={task.deliverable} />
      ) : (
        <Card size="small">
          <Typography.Text type="secondary">成片尚未生成</Typography.Text>
        </Card>
      )}

      <ReviewHistory taskId={task.id} />
    </Flex>
  )
}
