/**
 * @file 采集批次列表
 * @description 按类型（热点资讯 / 爆款内容）筛选、分页展示采集批次：检索词（关键词与 Hashtag，按钮形式，键盘可打开详情，悬停显示全部）与关联的行业采集配置、类型与触发方式、版位（爆款内容）或来源类型（热点资讯）、采集方式（不含引擎名）、状态、资料或内容数（新增数）、bot 结论与总分（采集成功但没有内容时显示“未搜到内容”并悬停说明原因，不显示待校验）、提交入库审批的数量与创建时间；有批次在采集或校验时自动刷新，点击行或检索词打开详情。
 */
import { ReloadOutlined } from '@ant-design/icons'
import type { IntelCollection, IntelCollectionKind } from '@knowframe/shared'
import { Alert, Button, Flex, Segmented, Table, Tag, Tooltip, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useMemo, useState } from 'react'
import { ScorecardTag } from '@/components/ScorecardTag'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useIntelCollections } from '../api/intel.api'
import { formatCollector, getEmptyCollectionHint } from '../intel-collection'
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

function TermsCell({
  collection,
  onOpen,
}: {
  collection: IntelCollection
  onOpen: (id: string) => void
}): React.JSX.Element {
  const terms = [...collection.keywords, ...collection.hashtags].join('、') || '（无检索词）'
  return (
    <Flex vertical gap={2} style={{ minWidth: 0 }}>
      <Tooltip title={terms} placement="topLeft">
        <Button
          type="link"
          size="small"
          style={{ padding: 0, height: 'auto', maxWidth: '100%', justifyContent: 'flex-start' }}
          onClick={event => {
            event.stopPropagation()
            onOpen(collection.id)
          }}
        >
          <span style={ONE_LINE}>{terms}</span>
        </Button>
      </Tooltip>
      <Typography.Text type="secondary" style={ONE_LINE}>
        {collection.topicName ?? '未关联行业配置'}
      </Typography.Text>
    </Flex>
  )
}

function ReviewCell({ collection }: { collection: IntelCollection }): React.JSX.Element {
  const empty = getEmptyCollectionHint(collection)
  if (!empty) return <ScorecardTag review={collection.review} />
  return (
    <Tooltip title={`${empty.reason}；${empty.advice}`}>
      <Tag>未搜到内容</Tag>
    </Tooltip>
  )
}

function ItemCountCell({ collection }: { collection: IntelCollection }): React.JSX.Element {
  const empty = getEmptyCollectionHint(collection)
  const count = `${collection.itemCount}（${collection.newItemCount}）`
  if (!empty) return <>{count}</>
  return (
    <Tooltip title={empty.reason}>
      <Typography.Text type="secondary">{count}</Typography.Text>
    </Tooltip>
  )
}

const ONE_LINE: React.CSSProperties = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

/** 各列宽度之和加检索词列的最小宽度；1440 宽屏下不出现横向滚动 */
const TABLE_SCROLL_X = 1140

const buildColumns = (onOpen: (id: string) => void): ColumnsType<IntelCollection> => [
  {
    title: '检索词 / 行业配置',
    key: 'terms',
    render: (_, item) => <TermsCell collection={item} onOpen={onOpen} />,
  },
  {
    title: '类型',
    key: 'kind',
    width: 96,
    render: (_, item) => (
      <Flex gap={4} wrap>
        <KindTag kind={item.kind} />
        <TriggerTag trigger={item.trigger} />
      </Flex>
    ),
  },
  {
    title: '版位 / 来源',
    key: 'scope',
    width: 180,
    render: (_, item) => <ScopeTags collection={item} />,
  },
  {
    title: '采集方式',
    key: 'collector',
    width: 96,
    render: (_, item) => formatCollector(item),
  },
  {
    title: '状态',
    key: 'status',
    width: 100,
    render: (_, item) => <CollectionStatusTag collection={item} />,
  },
  {
    title: '数量（新增）',
    key: 'items',
    width: 100,
    render: (_, item) => <ItemCountCell collection={item} />,
  },
  {
    title: 'bot 校验',
    key: 'review',
    width: 120,
    render: (_, item) => <ReviewCell collection={item} />,
  },
  { title: '入库候选', dataIndex: 'candidateCount', width: 84 },
  { title: '创建时间', dataIndex: 'createdAt', width: 150, render: formatDateTime },
]
interface CollectionTableProps {
  selectedId: string | undefined
  onOpen: (id: string) => void
}

export function CollectionTable({ selectedId, onOpen }: CollectionTableProps): React.JSX.Element {
  const [page, setPage] = useState(1)
  const [kind, setKind] = useState<KindFilter>(ALL_KINDS)
  const columns = useMemo(() => buildColumns(onOpen), [onOpen])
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
        columns={columns}
        dataSource={data?.items}
        loading={isFetching && !data}
        tableLayout="fixed"
        scroll={{ x: TABLE_SCROLL_X }}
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
          emptyText:
            '还没有采集批次，点击右上角“新建采集”手动发起，或等待每日定时采集、创建任务后自动采集',
        }}
      />
    </Flex>
  )
}
