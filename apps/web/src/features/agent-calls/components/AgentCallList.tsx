/**
 * @file Agent 调用记录列表
 * @description 将当前企业的筛选、页码与选中调用保存在地址中，仅把验证通过的业务参数传给列表查询。
 */
import { ReloadOutlined } from '@ant-design/icons'
import {
  type AgentCall,
  AgentCallQuerySchema,
  AgentCallStatus,
  AgentOperation,
  IdParamSchema,
} from '@knowframe/shared'
import { Button, Card, Empty, Flex, Input, Select, Spin, Table, Tag, Typography } from 'antd'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { formatDateTime } from '@/lib/format'
import { formatDuration, operationNames, statusTags } from '../agent-call'
import { useAgentCalls } from '../api/agent-calls.api'
import { AgentCallDrawer } from './AgentCallDrawer'
import { AgentCallError } from './AgentCallError'

const fields = AgentCallQuerySchema.shape
const operationOptions = Object.values(AgentOperation).map(value => ({
  value,
  label: operationNames[value],
}))
const statusOptions = Object.values(AgentCallStatus).map(value => ({
  value,
  label: statusTags[value].label,
}))

function SubjectSearch({
  value,
  onSearch,
}: {
  value?: string
  onSearch: (id?: string) => void
}): React.JSX.Element {
  const [invalid, setInvalid] = useState(false)
  return (
    <div style={{ flex: '1 1 280px', maxWidth: 400, minWidth: 0 }}>
      <Input.Search
        aria-label="按业务 ID 查询"
        defaultValue={value}
        placeholder="输入业务 ID（UUID）"
        allowClear
        enterButton="查询"
        status={invalid ? 'error' : undefined}
        onChange={() => setInvalid(false)}
        onSearch={text => {
          const id = fields.subjectId.safeParse(text.trim() || undefined)
          setInvalid(!id.success)
          if (id.success) onSearch(id.data)
        }}
      />
      {invalid && (
        <Typography.Text role="alert" type="danger">
          请输入完整的 UUID 格式业务 ID
        </Typography.Text>
      )}
    </div>
  )
}

export function AgentCallList(): React.JSX.Element {
  const [params, setParams] = useSearchParams()
  const query = {
    page: fields.page.safeParse(params.get('page')).data ?? 1,
    pageSize: 20,
    operation: fields.operation.safeParse(params.get('operation')).data,
    status: fields.status.safeParse(params.get('status')).data,
    subjectId: fields.subjectId.safeParse(params.get('subjectId')).data,
  }
  const call = IdParamSchema.shape.id.safeParse(params.get('call')).data
  const { data, isPending, isFetching, error, refetch } = useAgentCalls(query)
  const filtered = Boolean(query.operation || query.status || query.subjectId)
  const update = (
    key: 'operation' | 'status' | 'subjectId' | 'page' | 'call',
    value?: string,
  ): void => {
    const next = new URLSearchParams(params)
    if (key !== 'call') next.delete('page')
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next)
  }
  return (
    <Card size="small">
      <Flex vertical gap={16}>
        <Flex gap={10} align="start" wrap>
          <Select
            allowClear
            aria-label="按能力筛选"
            placeholder="全部能力"
            style={{ width: 178 }}
            options={operationOptions}
            value={query.operation}
            onChange={value => update('operation', value)}
          />
          <Select
            allowClear
            aria-label="按状态筛选"
            placeholder="全部状态"
            style={{ width: 120 }}
            options={statusOptions}
            value={query.status}
            onChange={value => update('status', value)}
          />
          <SubjectSearch
            key={query.subjectId}
            value={query.subjectId}
            onSearch={id => update('subjectId', id)}
          />
          {filtered && <Button onClick={() => setParams({})}>清空筛选</Button>}
          <Button
            icon={<ReloadOutlined />}
            loading={isFetching && !!data}
            onClick={() => void refetch()}
          >
            刷新
          </Button>
        </Flex>
        {error ? (
          <AgentCallError error={error} onRetry={refetch} />
        ) : isPending ? (
          <Spin aria-label="加载调用记录" style={{ paddingBlock: 48 }} />
        ) : !data.items.length ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={filtered ? '没有符合筛选条件的调用' : '当前企业暂无调用记录'}
          >
            {query.page > 1 && <Button onClick={() => update('page')}>返回第一页</Button>}
          </Empty>
        ) : (
          <Table<AgentCall>
            size="middle"
            rowKey="id"
            dataSource={data.items}
            scroll={{ x: 1040 }}
            tableLayout="fixed"
            columns={[
              {
                title: '调用能力',
                width: 160,
                render: (_, item) => operationNames[item.operation],
              },
              {
                title: '状态',
                width: 90,
                render: (_, item) => (
                  <Tag color={statusTags[item.status].color}>{statusTags[item.status].label}</Tag>
                ),
              },
              {
                title: '服务 / 引擎',
                ellipsis: true,
                render: (_, item) => `${item.provider} / ${item.engine}`,
              },
              {
                title: '业务 ID',
                width: 145,
                render: (_, { subjectId }) =>
                  subjectId ? (
                    <Typography.Text title={subjectId} copyable={{ text: subjectId }}>
                      {subjectId.slice(0, 8)}…
                    </Typography.Text>
                  ) : (
                    '—'
                  ),
              },
              { title: '开始时间', dataIndex: 'startedAt', width: 180, render: formatDateTime },
              { title: '耗时', dataIndex: 'durationMs', width: 102, render: formatDuration },
              { title: '尝试', dataIndex: 'attemptCount', width: 62, align: 'right' },
              { title: '反馈', dataIndex: 'feedbackCount', width: 62, align: 'right' },
              {
                title: '操作',
                width: 75,
                fixed: 'end',
                render: (_, item) => (
                  <Button
                    type="link"
                    size="small"
                    aria-label={`查看${operationNames[item.operation]}的调用详情`}
                    onClick={() => update('call', item.id)}
                  >
                    详情
                  </Button>
                ),
              },
            ]}
            pagination={{
              current: query.page,
              pageSize: query.pageSize,
              total: data.total,
              showSizeChanger: false,
              hideOnSinglePage: true,
              onChange: page => update('page', String(page)),
            }}
          />
        )}
      </Flex>
      <AgentCallDrawer id={call} onOpen={id => update('call', id)} />
    </Card>
  )
}
