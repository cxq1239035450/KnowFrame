/**
 * @file 知识版本阅读测试
 * @description 通过静态渲染校验版本原文、溯源字段和证据展示，确保外部内容不会被作为 HTML 执行。
 */
import type { KnowledgeVersion } from '@knowframe/shared'
import type { ReactNode, ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { KnowledgeVersionDetail } from './KnowledgeVersionDetail'

// 在 Node 中只验证阅读器交给展示组件的内容和复制值，不加载整套浏览器样式及图标。
vi.mock('@ant-design/icons', () => ({ LinkOutlined: () => null }))
vi.mock('antd', () => ({
  Typography: {
    Link: (props: ComponentProps<'a'>) => <a {...props} />,
    Text: ({ children, copyable }: { children: ReactNode; copyable: { text: string } }) => (
      <span data-copy={copyable.text}>{children}</span>
    ),
  },
  Collapse: ({ items }: { items: { label: string }[] }) => (
    <div>{items.map(item => item.label)}</div>
  ),
}))

const version: KnowledgeVersion = {
  entryId: '00000000-0000-4000-8000-000000000001',
  version: 3,
  content: '原文第一行\n<script>文字</script>',
  sourceUrl: 'https://example.com/article',
  createdAt: '2026-02-01T00:00:00Z',
  metadata: {
    assessment: { score: 85 },
    scorecard: { score: 92, verdict: 'pass' },
    evidence: [{ url: 'https://example.com/source', note: '报告原文' }],
  },
}

describe('知识版本详情', () => {
  it('显示选中版本、来源、评分及证据，正文保持纯文本', () => {
    const html = renderToStaticMarkup(<KnowledgeVersionDetail version={version} showSource />)
    expect(html).toContain('第 3 版')
    expect(html).toContain(version.entryId + '@v3')
    expect(html).toContain('href="https://example.com/article"')
    expect(html).toContain('原文第一行\n&lt;script&gt;文字&lt;/script&gt;')
    expect(html).toContain('85 分')
    expect(html).toContain('92 分')
    expect(html).toContain('报告原文')
    expect(html).toContain('原始元数据')
  })
  it('无元数据时隐藏空白区，非网页来源只显示文本', () => {
    const html = renderToStaticMarkup(
      <KnowledgeVersionDetail
        showSource
        version={{ ...version, version: 1, metadata: null, sourceUrl: 'data:text/plain,source' }}
      />,
    )
    expect(html).toContain('第 1 版')
    expect(html).toContain(version.entryId + '@v1')
    expect(html).toContain('data:text/plain,source')
    expect(html).not.toContain('href="data:')
    expect(html).not.toContain('原始元数据')
    expect(html).not.toContain('参考证据')
  })
})
