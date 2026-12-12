/**
 * @file 图谱关联面板
 * @description 未选中时显示当前图内条目，选中后列出双向引用和共同分组，可沿关联继续探索或查看正文与版本。
 */
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  AimOutlined,
  FileTextOutlined,
} from '@ant-design/icons'
import type { KnowledgeGraphEntry } from '@knowframe/shared'
import { Button, Empty, Flex, Tag, Typography } from 'antd'
import { formatDateTime } from '@/lib/format'
import { KIND_META } from '../knowledge-entry'
import { nodeColor, type GraphPreferences } from './graph-preferences'
import { connections, RELATIONS, siteOf, type Network } from './graph-model'

interface Props {
  prefs: GraphPreferences
  graph: Network
  selected?: string
  onSelect: (id?: string) => void
  onOpen?: (entry: KnowledgeGraphEntry) => void
  onFocus: (id: string) => void
  focused?: string
}

export function GraphInspector({
  graph,
  prefs,
  selected,
  onSelect,
  onOpen,
  onFocus,
  focused,
}: Props): React.JSX.Element {
  const node = selected ? graph.byId.get(selected) : undefined
  const entry = node?.entry
  const site = siteOf(entry?.sourceUrl ?? null)
  const items = node
    ? Array.from(connections(graph, node.id), ([id, reasons]) => ({
        n: graph.byId.get(id)!,
        hint: reasons.join(' · '),
      }))
    : graph.nodes
        .filter(n => n.entry)
        .map(n => ({ n, hint: n.entry ? KIND_META[n.entry.kind].label : '' }))
  return (
    <div className="kg-inspector" key={node?.id}>
      {node && (
        <div className="kg-summary">
          <Flex align="center" justify="space-between" gap={8}>
            <Button
              size="small"
              type="text"
              icon={<ArrowLeftOutlined />}
              onClick={() => onSelect()}
            >
              返回目录
            </Button>
            {entry ? (
              <Tag color={prefs.dark ? undefined : KIND_META[entry.kind].color}>
                {KIND_META[entry.kind].label}
              </Tag>
            ) : (
              node.group && <Tag>{RELATIONS[node.group]}</Tag>
            )}
          </Flex>
          <Typography.Title level={5} ellipsis={{ rows: 3, tooltip: node.label }}>
            {node.label}
          </Typography.Title>
          {entry && onOpen && (
            <p>
              第 {entry.currentVersion} 版 · {formatDateTime(entry.updatedAt)}
            </p>
          )}
          {site && <p>来源 · {site}</p>}
          <Flex wrap gap={8}>
            {entry && onOpen && (
              <Button type="primary" icon={<FileTextOutlined />} onClick={() => onOpen(entry)}>
                查看原文
              </Button>
            )}
            <Button icon={<AimOutlined />} disabled={!node.degree} onClick={() => onFocus(node.id)}>
              {focused === node.id ? '返回全局' : '局部图谱'}
            </Button>
          </Flex>
        </div>
      )}
      <div className="kg-list-title">
        <b>{node ? '关联条目' : '图内条目'}</b>
        <span>{items.length}</span>
      </div>
      <div className="kg-list" key={node?.id}>
        {!items.length && (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前关系下没有其他条目" />
        )}
        {items.map(({ n, hint }) => (
          <button key={n.id} type="button" onClick={() => onSelect(n.id)}>
            <i style={{ background: nodeColor(n, prefs) }} />
            <span>
              <span className="kg-row-title" title={n.label}>
                {n.label}
              </span>
              <small title={hint}>{hint}</small>
            </span>
            <ArrowRightOutlined />
          </button>
        ))}
      </div>
    </div>
  )
}
