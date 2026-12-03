/**
 * @file 情报资料表格
 * @description 分页展示情报资料及其溯源信息（来源、采集时间、发布时间），可按来源类型筛选、展开查看正文。
 */
import type { IntelItem, IntelSourceType } from '@knowframe/shared'
import { Alert, Flex, Select, Table, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useIntelList } from '../api/intel.api'
import { INTEL_SOURCE_META, INTEL_SOURCE_OPTIONS } from '../intel-source'

const PAGE_SIZE = 20

const COLUMNS: ColumnsType<IntelItem> = [
  { title: '标题', dataIndex: 'title', ellipsis: true },
  {
    title: '来源类型',
    dataIndex: ['provenance', 'sourceType'],
    width: 110,
    render: (type: IntelSourceType) => <Tag color={INTEL_SOURCE_META[type].color}>{INTEL_SOURCE_META[type].label}</Tag>,
  },
  {
    title: '来源',
    key: 'source',
    width: 220,
    ellipsis: true,
    render: (_, item) => (
      <Typography.Link href={item.provenance.sourceUrl} target="_blank" rel="noreferrer">
        {item.provenance.sourceName}
      </Typography.Link>
    ),
  },
  { title: '发布时间', dataIndex: ['provenance', 'publishedAt'], width: 180, render: formatDateTime },
  { title: '采集时间', dataIndex: ['provenance', 'fetchedAt'], width: 180, render: formatDateTime },
]

export function IntelTable(): React.JSX.Element {
  const [page, setPage] = useState(1)
  const [sourceType, setSourceType] = useState<IntelSourceType>()
  const { data, isFetching, error } = useIntelList({ page, pageSize: PAGE_SIZE, sourceType })

  return (
    <Flex vertical gap={16}>
      <Flex gap={8} align="center">
        <span>来源类型</span>
        <Select
          allowClear
          placeholder="全部"
          style={{ width: 160 }}
          options={INTEL_SOURCE_OPTIONS}
          value={sourceType}
          onChange={value => {
            setSourceType(value)
            setPage(1)
          }}
        />
      </Flex>
      {error && <Alert type="error" showIcon message={getErrorMessage(error)} />}
      <Table
        rowKey="id"
        columns={COLUMNS}
        dataSource={data?.items}
        loading={isFetching}
        expandable={{
          expandedRowRender: item => (
            <Typography.Paragraph className="pre-wrap">{item.content}</Typography.Paragraph>
          ),
        }}
        pagination={{ current: page, pageSize: PAGE_SIZE, total: data?.total ?? 0, onChange: setPage, showSizeChanger: false }}
        locale={{ emptyText: '暂无情报资料，创建任务后会自动采集' }}
      />
    </Flex>
  )
}
