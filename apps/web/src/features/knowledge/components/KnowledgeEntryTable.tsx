/**
 * @file 知识条目表格
 * @description 分页展示知识条目，可按类型（外部资料 / 归档作品 / 视频分析 / 用户画像）筛选，点击查看版本历史。
 */
import { type KnowledgeEntry, KnowledgeEntryKind } from '@knowframe/shared'
import { Alert, Button, Flex, Select, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useKnowledgeEntries } from '../api/knowledge.api'
import { KnowledgeVersionDrawer } from './KnowledgeVersionDrawer'

const PAGE_SIZE = 20

const KIND_META: Record<KnowledgeEntryKind, { label: string; color: string }> = {
  [KnowledgeEntryKind.SOURCE]: { label: '外部资料', color: 'blue' },
  [KnowledgeEntryKind.WORK]: { label: '归档作品', color: 'gold' },
  [KnowledgeEntryKind.ANALYSIS]: { label: '视频分析', color: 'purple' },
  [KnowledgeEntryKind.PERSONA]: { label: '用户画像', color: 'cyan' },
  [KnowledgeEntryKind.TREND]: { label: '爆款规律', color: 'magenta' },
}

export function KnowledgeEntryTable(): React.JSX.Element {
  const [page, setPage] = useState(1)
  const [kind, setKind] = useState<KnowledgeEntryKind>()
  const [selected, setSelected] = useState<KnowledgeEntry>()
  const { data, isFetching, error } = useKnowledgeEntries({ page, pageSize: PAGE_SIZE, kind })

  const columns: ColumnsType<KnowledgeEntry> = [
    { title: '标题', dataIndex: 'title', ellipsis: true },
    {
      title: '类型',
      dataIndex: 'kind',
      width: 110,
      render: (value: KnowledgeEntryKind) => (
        <Tag color={KIND_META[value].color}>{KIND_META[value].label}</Tag>
      ),
    },
    {
      title: '分类',
      dataIndex: 'category',
      width: 140,
      render: (value: string | null) => value ?? '-',
    },
    {
      title: '当前版本',
      dataIndex: 'currentVersion',
      width: 100,
      render: (value: number) => `v${value}`,
    },
    { title: '更新时间', dataIndex: 'updatedAt', width: 180, render: formatDateTime },
    {
      title: '操作',
      key: 'action',
      width: 100,
      render: (_, entry) => (
        <Button type="link" size="small" onClick={() => setSelected(entry)}>
          版本历史
        </Button>
      ),
    },
  ]

  return (
    <Flex vertical gap={16}>
      <Flex gap={8} align="center">
        <span>类型</span>
        <Select
          allowClear
          placeholder="全部"
          style={{ width: 160 }}
          value={kind}
          options={Object.values(KnowledgeEntryKind).map(value => ({
            value,
            label: KIND_META[value].label,
          }))}
          onChange={value => {
            setKind(value)
            setPage(1)
          }}
        />
      </Flex>
      {error && <Alert type="error" showIcon message={getErrorMessage(error)} />}
      <Table
        rowKey="id"
        columns={columns}
        dataSource={data?.items}
        loading={isFetching}
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          total: data?.total ?? 0,
          onChange: setPage,
          showSizeChanger: false,
        }}
        locale={{ emptyText: '知识库还是空的' }}
      />
      <KnowledgeVersionDrawer entry={selected} onClose={() => setSelected(undefined)} />
    </Flex>
  )
}
