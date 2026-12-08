/**
 * @file 采集批次列表
 * @description 按类型（热点资讯 / 爆款内容）筛选、分页展示采集批次：类型与触发方式、关联的行业采集配置、检索词（关键词与 Hashtag）、版位（爆款内容）或来源类型（热点资讯）、采集方式与引擎、状态、资料或内容数（新增数）、bot 结论与总分、提交入库审批的数量与创建时间；有批次在采集或校验时自动刷新，点击行打开详情。
 */
import { ReloadOutlined } from '@ant-design/icons'
import type { IntelCollection, IntelCollectionKind } from '@knowframe/shared'
import { Alert, Button, Flex, Segmented, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'
import { ScorecardTag } from '@/components/ScorecardTag'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useIntelCollections } from '../api/intel.api'
import { formatCollector } from '../intel-collection'
import { INTEL_SOURCE_META } from '../intel-source'
import { COLLECTION_KIND_OPTIONS } from '../social-labels'
import { CollectionStatusTag } from './CollectionStatusTag'
import { KindTag, PlacementTags, TriggerTag } from './SocialTags'

const PAGE_SIZE = 10

const ALL_KINDS = 'all'
type KindFilter = IntelCollectionKind | typeof ALL_KINDS
const KIND_FILTER_OPTIONS: { value: KindFilter; label: string }[] = [
  { value: ALL_KINDS, label: '全部' },
  ...COLLECTION_KIND_OPTIONS,
]

function ScopeTags({ collection }: { collection: IntelCollection }): React.JSX.Element {
  if (collection.kind === 'social') {
    return <PlacementTags placements={collection.placements} />
  }
  return (
    <Flex gap={4} wrap>
      {collection.sourceTypes.map(type => (
        <Tag key={type} color={INTEL_SOURCE_META[type].color}>
          {INTEL_SOURCE_META[type].label}
        </Tag>
      ))}
    </Flex>
  )
}

const COLUMNS: ColumnsType<IntelCollection> = [
  {
    title: '类型',
    key: 'kind',
    width: 150,
    render: (_, item) => (
      <Flex gap={4} wrap>
        <KindTag kind={item.kind} />
        <TriggerTag trigger={item.trigger} />
      </Flex>
    ),
  },
  {
    title: '行业配置',
    dataIndex: 'topicName',
    width: 120,
    render: (topicName: string | null) => topicName ?? '—',
  },
  {
    title: '检索词',
    key: 'terms',
    render: (_, item) => (
      <Flex gap={4} wrap>
        {item.keywords.map(keyword => (
          <Tag key={keyword}>{keyword}</Tag>
        ))}
        {item.hashtags.map(hashtag => (
          <Tag key={hashtag} color="blue">
            {hashtag}
          </Tag>
        ))}
      </Flex>
    ),
  },
  {
    title: '版位 / 来源',
    key: 'scope',
    width: 220,
    render: (_, item) => <ScopeTags collection={item} />,
  },
  {
    title: '采集方式',
    key: 'collector',
    width: 130,
    render: (_, item) => formatCollector(item),
  },
  {
    title: '状态',
    key: 'status',
    width: 110,
    render: (_, item) => <CollectionStatusTag collection={item} />,
  },
  {
    title: '数量（新增）',
    key: 'items',
    width: 110,
    render: (_, item) => `${item.itemCount}（${item.newItemCount}）`,
  },
  {
    title: 'bot 校验',
    key: 'review',
    width: 130,
    render: (_, item) => <ScorecardTag review={item.review} />,
  },
  { title: '入库候选', dataIndex: 'candidateCount', width: 90 },
  { title: '创建时间', dataIndex: 'createdAt', width: 170, render: formatDateTime },
]

interface CollectionTableProps {
  selectedId: string | undefined
  onOpen: (id: string) => void
}

export function CollectionTable({ selectedId, onOpen }: CollectionTableProps): React.JSX.Element {
  const [page, setPage] = useState(1)
  const [kind, setKind] = useState<KindFilter>(ALL_KINDS)
  const { data, isFetching, error, refetch } = useIntelCollections({
    page,
    pageSize: PAGE_SIZE,
    ...(kind === ALL_KINDS ? {} : { kind }),
  })

  return (
    <Flex vertical gap={12}>
      <Flex justify="space-between" align="center" gap={8} wrap>
        <Segmented<KindFilter>
          size="small"
          options={KIND_FILTER_OPTIONS}
          value={kind}
          onChange={value => {
            setKind(value)
            setPage(1)
          }}
        />
        <Button size="small" icon={<ReloadOutlined />} onClick={() => void refetch()}>
          刷新
        </Button>
      </Flex>
      {error && (
        <Alert type="error" showIcon title={`读取采集批次失败：${getErrorMessage(error)}`} />
      )}
      <Table
        rowKey="id"
        size="middle"
        columns={COLUMNS}
        dataSource={data?.items}
        loading={isFetching && !data}
        scroll={{ x: 1400 }}
        rowClassName={item => (item.id === selectedId ? 'ant-table-row-selected' : '')}
        onRow={item => ({ onClick: () => onOpen(item.id), style: { cursor: 'pointer' } })}
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          total: data?.total ?? 0,
          onChange: setPage,
          showSizeChanger: false,
        }}
        locale={{
          emptyText: '还没有采集批次，可在上方手动发起采集，或等待每日定时采集、创建任务后自动采集',
        }}
      />
    </Flex>
  )
}
