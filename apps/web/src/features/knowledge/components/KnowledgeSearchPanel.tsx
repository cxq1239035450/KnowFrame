/**
 * @file 语义检索与相关知识
 * @description 按当前企业和类型检索，按相关性展示原文摘要、引用版本和来源。点击标题打开文档，清除结果后回到列表。
 */
import { CloseOutlined, FileTextOutlined, LinkOutlined, SearchOutlined } from '@ant-design/icons'
import type { KnowledgeSearchHit, KnowledgeEntryKind } from '@knowframe/shared'
import { Alert, Button, Flex, Input, Tooltip } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import { useKnowledgeSearch } from '../api/knowledge.api'
import type { KnowledgeEntryTarget } from './KnowledgeEntryDrawer'
import './knowledge-list.css'

const TOP_K = 5

function SearchHitItem({
  hit,
  onOpen,
}: {
  hit: KnowledgeSearchHit
  onOpen: (entry: KnowledgeEntryTarget) => void
}): React.JSX.Element {
  const { citation } = hit
  const source = citation.sourceUrl
  return (
    <li className="knowledge-search-hit">
      <Flex gap={12} align="center">
        <Tooltip title={hit.title} placement="topLeft" mouseEnterDelay={0.4}>
          <button
            type="button"
            className="knowledge-doc-title"
            onClick={() => onOpen({ id: hit.entryId, title: hit.title })}
          >
            <FileTextOutlined aria-hidden="true" />
            <span>{hit.title}</span>
          </button>
        </Tooltip>
        <span className="knowledge-search-score">相似度 {(hit.score * 100).toFixed(1)}%</span>
      </Flex>
      <p>{hit.excerpt}</p>
      <Flex align="center" gap={10} wrap className="knowledge-search-citation">
        <span title={citation.entryId}>
          引用 {citation.entryId.slice(0, 8)} · 第 {citation.version} 版
        </span>
        {source &&
          (/^https?:\/\//i.test(source) ? (
            <a href={source} target="_blank" rel="noopener noreferrer">
              <LinkOutlined aria-hidden="true" /> 查看来源
            </a>
          ) : (
            <span>{source}</span>
          ))}
      </Flex>
    </li>
  )
}

export function KnowledgeSearchPanel({
  profileId,
  kind,
  onOpen,
}: {
  kind: KnowledgeEntryKind | undefined
  profileId: string
  onOpen: (entry: KnowledgeEntryTarget) => void
}): React.JSX.Element {
  const search = useKnowledgeSearch()
  const [input, setInput] = useState('')
  const clear = (): void => {
    search.reset()
    setInput('')
  }
  const run = (value: string): void => {
    const query = value.trim()
    if (!query) {
      clear()
      return
    }
    search.mutate({
      query,
      topK: TOP_K,
      ...(kind && { kinds: [kind] }),
      profileId,
    })
  }

  return (
    <div className="knowledge-search-panel">
      <Input.Search
        aria-label="语义检索知识库"
        placeholder="输入关键词或一句话"
        enterButton="语义检索"
        prefix={<SearchOutlined aria-hidden="true" />}
        allowClear
        maxLength={1000}
        loading={search.isPending}
        value={input}
        onChange={event => setInput(event.target.value)}
        onSearch={run}
      />
      {search.error && (
        <Alert
          className="knowledge-search-feedback"
          type="error"
          showIcon
          title={getErrorMessage(search.error)}
        />
      )}
      {search.data && (
        <section aria-label="语义检索结果" aria-live="polite" className="knowledge-search-feedback">
          <Flex gap={12} align="center" justify="space-between">
            <span className="knowledge-search-summary" title={search.variables?.query}>
              {search.data.length
                ? `${search.data.length} 条相关知识`
                : '没有找到相关知识，换个说法试试'}
              {search.data.length > 0 && search.variables?.query && ` · ${search.variables.query}`}
            </span>
            <Button size="small" type="text" icon={<CloseOutlined />} onClick={clear}>
              清除结果
            </Button>
          </Flex>
          {search.data.length > 0 && (
            <ol>
              {search.data.map(hit => (
                <SearchHitItem key={`${hit.entryId}-${hit.version}`} hit={hit} onOpen={onOpen} />
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  )
}
