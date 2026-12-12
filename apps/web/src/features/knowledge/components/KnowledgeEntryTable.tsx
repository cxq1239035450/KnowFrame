/**
 * @file 知识条目列表
 * @description 按企业和类型分页浏览已入库文档，点击标题或整行打开详情，窄屏将元数据收在标题下方。
 */
import { FileTextOutlined } from '@ant-design/icons'
import type { KnowledgeEntry, KnowledgeEntryKind } from '@knowframe/shared'
import { Alert, Button, Empty, Flex, Table, Tooltip } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'
import { ownerLabel, useProfileNames } from '@/lib/enterprise-profiles'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useKnowledgeEntries } from '../api/knowledge.api'
import { entryCategoryLabel, KIND_META } from '../knowledge-entry'
import './knowledge-list.css'

const PAGE_SIZE = 20

function entryType(entry: KnowledgeEntry): string {
  return [KIND_META[entry.kind].label, entryCategoryLabel(entry)].filter(Boolean).join(' · ')
}

export function KnowledgeEntryTable({
  profileId,
  kind,
  onOpen,
}: {
  kind: KnowledgeEntryKind | undefined
  profileId: string
  onOpen: (entry: KnowledgeEntry) => void
}): React.JSX.Element {
  const [page, setPage] = useState(1)
  const names = useProfileNames()
  const { data, isFetching, error, refetch } = useKnowledgeEntries({
    page,
    pageSize: PAGE_SIZE,
    kind,
    profileId,
  })
  const columns: ColumnsType<KnowledgeEntry> = [
    {
      title: (
        <Flex gap={8} align="center">
          <span>知识条目</span>
          {data && <span className="knowledge-doc-count">{data.total}</span>}
        </Flex>
      ),
      key: 'title',
      render: (_, entry) => (
        <div className="knowledge-doc-primary">
          <Tooltip title={entry.title} placement="topLeft" mouseEnterDelay={0.4}>
            <button
              type="button"
              className="knowledge-doc-title"
              onClick={event => {
                event.stopPropagation()
                onOpen(entry)
              }}
            >
              <FileTextOutlined aria-hidden="true" />
              <span>{entry.title}</span>
            </button>
          </Tooltip>
          <div className="knowledge-doc-mobile">
            <span>{entryType(entry)}</span>
            <span>{ownerLabel(entry.profileId, names)}</span>
            <span>v{entry.currentVersion}</span>
            <time dateTime={entry.updatedAt}>{formatDateTime(entry.updatedAt)}</time>
          </div>
        </div>
      ),
    },
    {
      title: '类型',
      key: 'kind',
      responsive: ['md'],
      width: '18%',
      render: (_, entry) => (
        <span className="knowledge-doc-value" title={entryType(entry)}>
          {entryType(entry)}
        </span>
      ),
    },
    {
      title: '归属企业',
      key: 'profileId',
      responsive: ['md'],
      width: '17%',
      render: (_, entry) => {
        const label = ownerLabel(entry.profileId, names)
        return (
          <span className="knowledge-doc-value" title={label}>
            {label}
          </span>
        )
      },
    },
    {
      title: '版本',
      dataIndex: 'currentVersion',
      responsive: ['md'],
      width: 74,
      render: (version: number) => <span className="knowledge-doc-value">v{version}</span>,
    },
    {
      title: '更新时间',
      dataIndex: 'updatedAt',
      responsive: ['md'],
      width: 152,
      align: 'right',
      render: (updatedAt: string) => {
        const time = formatDateTime(updatedAt)
        return (
          <time className="knowledge-doc-value" dateTime={updatedAt} title={time}>
            {time.replace(/:\d{2}$/, '')}
          </time>
        )
      },
    },
  ]
  return (
    <Flex vertical gap={8} className="knowledge-documents">
      {error && (
        <Alert
          type="error"
          showIcon
          title={getErrorMessage(error)}
          action={
            <Button size="small" onClick={() => void refetch()}>
              重试
            </Button>
          }
        />
      )}
      {(!error || data) && (
        <Table
          rowKey="id"
          size="small"
          tableLayout="fixed"
          columns={columns}
          dataSource={data?.items}
          loading={isFetching}
          onRow={entry => ({ onClick: () => onOpen(entry) })}
          pagination={{
            current: page,
            pageSize: PAGE_SIZE,
            total: data?.total ?? 0,
            onChange: setPage,
            showSizeChanger: false,
            hideOnSinglePage: true,
            responsive: true,
          }}
          locale={{
            emptyText: isFetching ? null : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  kind ? '没有符合条件的条目，试试其他类型。' : '审批通过后，知识条目会出现在这里。'
                }
              />
            ),
          }}
        />
      )}
    </Flex>
  )
}
