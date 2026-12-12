/**
 * @file 热点资讯表格
 * @description 分页展示热点资讯（按关键词采集的情报资料）及其溯源信息（来源、采集时间、发布时间），可按关键词（标题与正文）搜索、按来源类型筛选、展开查看正文；标题过长时省略，悬停显示完整标题。
 */
import type { IntelItem, IntelSourceType } from '@knowframe/shared'
import { Alert, Flex, Input, Select, Table, Tag, Tooltip, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useIntelList } from '../api/intel.api'
import { INTEL_SOURCE_META, INTEL_SOURCE_OPTIONS } from '../intel-source'

const PAGE_SIZE = 20

const COLUMNS: ColumnsType<IntelItem> = [
  {
    title: '标题',
    dataIndex: 'title',
    ellipsis: { showTitle: false },
    render: (title: string) => (
      <Tooltip title={title} placement="topLeft">
        <span>{title}</span>
      </Tooltip>
    ),
  },
  {
    title: '来源类型',
    dataIndex: ['provenance', 'sourceType'],
    width: 110,
    render: (type: IntelSourceType) => (
      <Tag color={INTEL_SOURCE_META[type].color}>{INTEL_SOURCE_META[type].label}</Tag>
    ),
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
  {
    title: '发布时间',
    dataIndex: ['provenance', 'publishedAt'],
    width: 180,
    render: formatDateTime,
  },
  { title: '采集时间', dataIndex: ['provenance', 'fetchedAt'], width: 180, render: formatDateTime },
]

export function IntelTable(): React.JSX.Element {
  const [page, setPage] = useState(1)
  const [sourceType, setSourceType] = useState<IntelSourceType>()
  const [keyword, setKeyword] = useState<string>()
  const { data, isFetching, error } = useIntelList({
    page,
    pageSize: PAGE_SIZE,
    sourceType,
    keyword,
  })

  return (
    <Flex vertical gap={16}>
      <Flex gap={8} align="center" wrap>
        <Input.Search
          allowClear
          aria-label="搜索热点资讯"
          placeholder="搜索标题或正文"
          maxLength={100}
          style={{ width: 280 }}
          onSearch={value => {
            setKeyword(value.trim() || undefined)
            setPage(1)
          }}
        />
        <Select
          allowClear
          aria-label="来源类型"
          placeholder="全部来源类型"
          style={{ width: 160 }}
          options={INTEL_SOURCE_OPTIONS}
          value={sourceType}
          onChange={value => {
            setSourceType(value)
            setPage(1)
          }}
        />
      </Flex>
      {error && <Alert type="error" showIcon title={getErrorMessage(error)} />}
      <Table
        rowKey="id"
        scroll={{ x: 980 }}
        columns={COLUMNS}
        dataSource={data?.items}
        loading={isFetching && !data}
        expandable={{
          expandedRowRender: item => (
            <Typography.Paragraph className="pre-wrap">{item.content}</Typography.Paragraph>
          ),
        }}
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          total: data?.total ?? 0,
          onChange: setPage,
          showSizeChanger: false,
        }}
        locale={{
          emptyText: keyword
            ? `没有包含“${keyword}”的热点资讯，换个关键词试试`
            : '暂无热点资讯，创建任务、在“采集批次”中手动采集或每日定时采集后会出现在这里',
        }}
      />
    </Flex>
  )
}
