/**
 * @file 热点资讯表格
 * @description 分页展示热点资讯（按关键词采集的情报资料）及其溯源信息（来源、采集时间、发布时间），可按关键词（标题与正文）搜索、按来源类型筛选、按采集批次过滤（来自批次详情的“查看本批结果”，可清除）、展开查看正文；每行可“用于脚本”，把标题、摘要与来源带入脚本创作。没有资讯时提供去采集批次的按钮。
 */
import { EditOutlined } from '@ant-design/icons'
import type { IntelItem, IntelSourceType } from '@knowframe/shared'
import { Alert, Button, Empty, Flex, Input, Select, Table, Tag, Tooltip, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'
import { Link } from 'react-router'
import { buildScriptBrief, intelTabUrl, scriptBriefUrl } from '@/lib/flow-links'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useIntelList } from '../api/intel.api'
import { INTEL_SOURCE_META, INTEL_SOURCE_OPTIONS } from '../intel-source'
import { BatchFilterTag } from './BatchFilterTag'

const PAGE_SIZE = 20

const briefUrl = (item: IntelItem): string =>
  scriptBriefUrl(
    buildScriptBrief({
      title: item.title,
      content: item.content,
      sourceName: item.provenance.sourceName,
      sourceUrl: item.provenance.sourceUrl,
    }),
  )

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
    width: 200,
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
    width: 170,
    render: formatDateTime,
  },
  { title: '采集时间', dataIndex: ['provenance', 'fetchedAt'], width: 170, render: formatDateTime },
  {
    title: '操作',
    key: 'action',
    width: 100,
    render: (_, item) => (
      <Tooltip title="把标题、摘要与来源带入脚本创作">
        <Link to={briefUrl(item)}>
          <EditOutlined /> 用于脚本
        </Link>
      </Tooltip>
    ),
  },
]

interface IntelTableProps {
  /** 只显示这个采集批次的资讯 */
  batchId?: string
  onClearBatch?: () => void
}

export function IntelTable({ batchId, onClearBatch }: IntelTableProps): React.JSX.Element {
  const [page, setPage] = useState(1)
  const [sourceType, setSourceType] = useState<IntelSourceType>()
  const [keyword, setKeyword] = useState<string>()
  const { data, isFetching, error } = useIntelList({
    page,
    pageSize: PAGE_SIZE,
    sourceType,
    keyword,
    ...(batchId ? { collectionId: batchId } : {}),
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
        {batchId && onClearBatch && <BatchFilterTag onClear={onClearBatch} />}
      </Flex>
      {error && <Alert type="error" showIcon title={getErrorMessage(error)} />}
      <Table
        rowKey="id"
        scroll={{ x: 1060 }}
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
          emptyText: keyword ? (
            `没有包含“${keyword}”的热点资讯，换个关键词试试`
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无热点资讯">
              <Link to={intelTabUrl('collections')}>
                <Button type="primary">去采集批次</Button>
              </Link>
            </Empty>
          ),
        }}
      />
    </Flex>
  )
}
