/**
 * @file 采集批次的资料列表
 * @description 分页展示某个采集批次首次采集到的情报资料（标题、来源、发布时间），可展开查看正文。
 */
import type { IntelItem, IntelSourceType } from '@knowframe/shared'
import { Alert, Table, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useIntelList } from '../api/intel.api'
import { INTEL_SOURCE_META } from '../intel-source'

const PAGE_SIZE = 10

const COLUMNS: ColumnsType<IntelItem> = [
  {
    title: '标题',
    key: 'title',
    ellipsis: true,
    render: (_, item) => (
      <Typography.Link href={item.provenance.sourceUrl} target="_blank" rel="noreferrer">
        {item.title}
      </Typography.Link>
    ),
  },
  {
    title: '类型',
    dataIndex: ['provenance', 'sourceType'],
    width: 100,
    render: (type: IntelSourceType) => (
      <Tag color={INTEL_SOURCE_META[type].color}>{INTEL_SOURCE_META[type].label}</Tag>
    ),
  },
  { title: '来源', dataIndex: ['provenance', 'sourceName'], width: 140, ellipsis: true },
  {
    title: '发布时间',
    dataIndex: ['provenance', 'publishedAt'],
    width: 170,
    render: formatDateTime,
  },
]

export function CollectionItemsTable({
  collectionId,
}: {
  collectionId: string
}): React.JSX.Element {
  const [page, setPage] = useState(1)
  const { data, isFetching, error } = useIntelList({ collectionId, page, pageSize: PAGE_SIZE })

  return (
    <>
      {error && <Alert type="error" showIcon title={`读取资料失败：${getErrorMessage(error)}`} />}
      <Table
        rowKey="id"
        size="small"
        columns={COLUMNS}
        dataSource={data?.items}
        loading={isFetching && !data}
        expandable={{
          expandedRowRender: item => (
            <Typography.Paragraph className="pre-wrap" style={{ maxHeight: 240, overflow: 'auto' }}>
              {item.content}
            </Typography.Paragraph>
          ),
        }}
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          total: data?.total ?? 0,
          onChange: setPage,
          showSizeChanger: false,
          size: 'small',
        }}
        locale={{ emptyText: '这个批次没有新采集到的资料' }}
      />
    </>
  )
}
