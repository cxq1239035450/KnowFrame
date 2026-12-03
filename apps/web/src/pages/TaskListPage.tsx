/**
 * @file 任务列表页
 * @description 展示任务及其状态，可按状态筛选、提交新需求；存在进行中的任务时自动刷新。
 */
import { PlusOutlined } from '@ant-design/icons'
import { type Task, type TaskStatus } from '@knowframe/shared'
import { Alert, Button, Flex, Select, Table, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useTaskList } from '@/features/tasks/api/tasks.api'
import { CreateTaskModal } from '@/features/tasks/components/CreateTaskModal'
import { TaskStatusTag } from '@/features/tasks/components/TaskStatusTag'
import { TASK_STATUS_OPTIONS } from '@/features/tasks/task-status'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'

const PAGE_SIZE = 20

const COLUMNS: ColumnsType<Task> = [
  { title: '标题', dataIndex: 'title', ellipsis: true, render: (title: string, task) => <Link to={`/tasks/${task.id}`}>{title}</Link> },
  { title: '状态', dataIndex: 'status', width: 110, render: (status: TaskStatus) => <TaskStatusTag status={status} /> },
  { title: '关键词', dataIndex: 'keywords', ellipsis: true, render: (keywords: string[]) => keywords.join('、') },
  { title: '返工轮数', dataIndex: 'reworkRound', width: 100 },
  { title: '更新时间', dataIndex: 'updatedAt', width: 180, render: formatDateTime },
]

export function TaskListPage(): React.JSX.Element {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<TaskStatus>()
  const [creating, setCreating] = useState(false)
  const { data, isFetching, error } = useTaskList({ page, pageSize: PAGE_SIZE, status })

  return (
    <Flex vertical gap={16}>
      <Flex justify="space-between" align="center">
        <Typography.Title level={3} style={{ margin: 0 }}>
          任务编排
        </Typography.Title>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>
          提交需求
        </Button>
      </Flex>
      <Flex gap={8} align="center">
        <span>状态</span>
        <Select
          allowClear
          placeholder="全部"
          style={{ width: 160 }}
          options={TASK_STATUS_OPTIONS}
          value={status}
          onChange={value => {
            setStatus(value)
            setPage(1)
          }}
        />
      </Flex>
      {error && <Alert type="error" showIcon message={getErrorMessage(error)} />}
      <Table
        rowKey="id"
        columns={COLUMNS}
        dataSource={data?.items}
        loading={isFetching && !data}
        pagination={{ current: page, pageSize: PAGE_SIZE, total: data?.total ?? 0, onChange: setPage, showSizeChanger: false }}
        locale={{ emptyText: '还没有任务，点击右上角提交需求' }}
      />
      <CreateTaskModal
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={task => {
          setCreating(false)
          navigate(`/tasks/${task.id}`)
        }}
      />
    </Flex>
  )
}
