/**
 * @file 知识笔记阅读抽屉
 * @description 从列表、检索或图谱打开只读笔记，可切换 Markdown 阅读和原文。复制始终使用所选版本未改动的正文。
 */
import { FileTextOutlined, HistoryOutlined, LockOutlined } from '@ant-design/icons'
import type { KnowledgeEntry } from '@knowframe/shared'
import {
  Alert,
  Button,
  ConfigProvider,
  Drawer,
  Empty,
  Flex,
  Segmented,
  Select,
  Skeleton,
  Typography,
  type ThemeConfig,
} from 'antd'
import { useState } from 'react'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useKnowledgeVersions } from '../api/knowledge.api'
import { entryCategoryLabel, KIND_META, splitVersions } from '../knowledge-entry'
import { KnowledgeVersionDetail } from './KnowledgeVersionDetail'
import './knowledge-note.css'

/** 检索结果可能只包含条目编号和标题。 */
export type KnowledgeEntryTarget = Pick<KnowledgeEntry, 'id' | 'title'> &
  Partial<Omit<KnowledgeEntry, 'id' | 'title'>>

interface KnowledgeEntryDrawerProps {
  entry: KnowledgeEntryTarget | undefined
  onClose: () => void
}

const NOTE_THEME: ThemeConfig = {
  token: {
    colorText: '#36363e',
    colorTextHeading: '#36363e',
    colorTextSecondary: '#696971',
    colorPrimary: '#7954c8',
    colorLink: '#7049b9',
    colorLinkHover: '#5a36a1',
    colorBorder: '#dfdfe4',
    colorBorderSecondary: '#e8e8eb',
    colorSplit: '#e8e8eb',
    borderRadius: 6,
  },
}

function NoteReader({ entry }: { entry: KnowledgeEntryTarget }): React.JSX.Element {
  const { data, isPending, error, refetch } = useKnowledgeVersions(entry.id)
  const [selected, setSelected] = useState<number>()
  const [showSource, setShowSource] = useState(false)
  const { current, history } = splitVersions(data ?? [], entry.currentVersion)
  const category =
    entry.kind && entryCategoryLabel({ kind: entry.kind, category: entry.category ?? null })

  if (error)
    return (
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
    )
  if (isPending) return <Skeleton active paragraph={{ rows: 8 }} />
  if (!current) return <Empty description="这个条目还没有版本内容" />
  const version = history.find(item => item.version === selected) ?? current
  return (
    <>
      <div className="knowledge-note-toolbar">
        <Flex align="center" gap={6}>
          <HistoryOutlined />
          {history.length > 0 ? (
            <Select<number>
              size="small"
              aria-label="切换笔记版本"
              variant="borderless"
              value={version.version}
              popupMatchSelectWidth={238}
              onChange={value => setSelected(value === current.version ? undefined : value)}
              options={[current, ...history].map(item => ({
                value: item.version,
                label: '第 ' + item.version + ' 版 · ' + (item === current ? '当前' : '历史'),
                date: item.createdAt,
              }))}
              optionRender={({ data: item }) => (
                <Flex vertical>
                  <span>{item.label}</span>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {formatDateTime(item.date)}
                  </Typography.Text>
                </Flex>
              )}
            />
          ) : (
            <span>第 {version.version} 版 · 当前</span>
          )}
        </Flex>
        <Flex align="center" gap={12}>
          <Segmented<'read' | 'source'>
            size="small"
            aria-label="正文显示方式"
            options={[
              { value: 'read', label: '阅读' },
              { value: 'source', label: '原文' },
            ]}
            value={showSource ? 'source' : 'read'}
            onChange={value => setShowSource(value === 'source')}
          />
          <Typography.Text
            copyable={{ text: version.content, tooltips: ['复制正文', '正文已复制'] }}
          >
            复制正文
          </Typography.Text>
        </Flex>
      </div>
      <div
        className="knowledge-note-scroll"
        key={version.version}
        tabIndex={0}
        aria-label="笔记阅读区"
        role="region"
      >
        <article className="knowledge-note">
          <Flex className="knowledge-note-context" align="center" wrap gap={10}>
            {entry.kind && (
              <span className="knowledge-note-kind">{KIND_META[entry.kind].label}</span>
            )}
            {category && <span>{category}</span>}
            {entry.updatedAt && (
              <time dateTime={entry.updatedAt}>条目更新于 {formatDateTime(entry.updatedAt)}</time>
            )}
          </Flex>
          <h1>{entry.title}</h1>
          <KnowledgeVersionDetail version={version} title={entry.title} showSource={showSource} />
        </article>
      </div>
    </>
  )
}

export function KnowledgeEntryDrawer({
  entry,
  onClose,
}: KnowledgeEntryDrawerProps): React.JSX.Element {
  return (
    <ConfigProvider theme={NOTE_THEME}>
      <Drawer
        size="large"
        open={Boolean(entry)}
        onClose={onClose}
        destroyOnHidden
        classNames={{ header: 'knowledge-note-header', body: 'knowledge-note-body' }}
        title={
          <Flex align="center" gap={8}>
            <FileTextOutlined />
            知识笔记
          </Flex>
        }
        extra={
          <Flex align="center" gap={5} className="knowledge-note-readonly">
            <LockOutlined />
            只读
          </Flex>
        }
      >
        {entry && <NoteReader key={entry.id} entry={entry} />}
      </Drawer>
    </ConfigProvider>
  )
}
