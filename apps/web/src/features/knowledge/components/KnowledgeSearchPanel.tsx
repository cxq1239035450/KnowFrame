/**
 * @file 知识检索面板
 * @description 输入问题做语义检索，展示命中片段、相似度与引用依据（条目、版本、来源）。
 */
import type { KnowledgeSearchHit } from '@knowframe/shared'
import { Alert, Card, Empty, Flex, Input, Tag, Typography } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useKnowledgeSearch } from '../api/knowledge.api'

const TOP_K = 5

function SearchHitCard({ hit }: { hit: KnowledgeSearchHit }): React.JSX.Element {
  const { citation } = hit
  return (
    <Card
      size="small"
      title={hit.title}
      extra={<Tag color="blue">相似度 {(hit.score * 100).toFixed(1)}%</Tag>}
    >
      <Typography.Paragraph className="pre-wrap">{hit.excerpt}</Typography.Paragraph>
      <Typography.Text type="secondary">
        引用：条目 {citation.entryId.slice(0, 8)} · 第 {citation.version} 版
        {citation.sourceUrl && (
          <>
            {' · '}
            <Typography.Link href={citation.sourceUrl} target="_blank" rel="noreferrer">
              来源
            </Typography.Link>
          </>
        )}
      </Typography.Text>
    </Card>
  )
}

export function KnowledgeSearchPanel(): React.JSX.Element {
  const search = useKnowledgeSearch()

  return (
    <Flex vertical gap={12}>
      <Input.Search
        placeholder="输入问题，例如：竞品最近的发布节奏"
        enterButton="检索"
        allowClear
        loading={search.isPending}
        onSearch={value => {
          const query = value.trim()
          if (query) search.mutate({ query, topK: TOP_K })
        }}
      />
      {search.error && <Alert type="error" showIcon message={getErrorMessage(search.error)} />}
      {search.data &&
        (search.data.length ? (
          search.data.map(hit => <SearchHitCard key={`${hit.entryId}-${hit.version}`} hit={hit} />)
        ) : (
          <Empty description="没有找到相关知识" />
        ))}
    </Flex>
  )
}
