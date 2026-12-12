/**
 * @file 知识列表和语义检索展示测试
 * @description 使用静态渲染检查文档标题、筛选范围、引用版本和检索摘要，避免链接和标题被当作任意 HTML。
 */
import { KnowledgeEntryKind, type KnowledgeEntry, type KnowledgeSearchHit } from '@knowframe/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { KnowledgeEntryTable } from './KnowledgeEntryTable'
import { KnowledgeSearchPanel } from './KnowledgeSearchPanel'

const { entries, search } = vi.hoisted(() => ({ entries: vi.fn(), search: vi.fn() }))
vi.mock('../api/knowledge.api', () => ({
  useKnowledgeEntries: entries,
  useKnowledgeSearch: search,
}))
vi.mock('@/lib/enterprise-profiles', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/enterprise-profiles')>()),
  useProfileNames: () => new Map([['company', '样例企业']]),
}))

const props = { kind: KnowledgeEntryKind.SOURCE, profileId: 'company', onOpen: vi.fn() }
const entry: KnowledgeEntry = {
  id: '00000000-0000-4000-8000-000000000001',
  kind: KnowledgeEntryKind.SOURCE,
  title: '近一周的行业动态',
  category: 'industry',
  profileId: 'company',
  currentVersion: 3,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-05T00:00:00Z',
}

function renderSearch(sourceUrl: string): string {
  const hit: KnowledgeSearchHit = {
    entryId: entry.id,
    title: entry.title,
    version: 3,
    score: 0.925,
    excerpt: '样例<script>摘要</script>',
    citation: { entryId: entry.id, version: 3, title: entry.title, sourceUrl },
  }
  search.mockReturnValue({ data: [hit], variables: { query: '行业动态' } })
  return renderToStaticMarkup(<KnowledgeSearchPanel {...props} />)
}

describe('知识库列表', () => {
  it('保留企业和类型筛选，文档标题可以用键盘打开', () => {
    entries.mockReturnValue({ data: { items: [entry], total: 1 }, isFetching: false })
    const html = renderToStaticMarkup(<KnowledgeEntryTable {...props} />)
    expect(entries).toHaveBeenCalledWith({
      page: 1,
      pageSize: 20,
      profileId: 'company',
      kind: entry.kind,
    })
    expect(html).toContain('class="knowledge-doc-title"')
    expect(html).toContain(entry.title)
    expect(html).toContain('外部资料 · 行业资讯')
    expect(html).toContain('样例企业')
    expect(html).toContain('v3')
  })
  it('搜索结果保留相关程度、摘要、引用及来源', () => {
    const html = renderSearch('https://example.com/report')
    expect(html).toContain('92.5%')
    expect(html).toContain('样例&lt;script&gt;摘要&lt;/script&gt;')
    expect(html).toContain('第 3 版')
    expect(html).toContain('href="https://example.com/report"')
  })
  it('非网页来源只显示文字', () => {
    const html = renderSearch('data:text/plain,sample')
    expect(html).not.toContain('href="data:')
    expect(html).toContain('data:text/plain,sample')
  })
})
