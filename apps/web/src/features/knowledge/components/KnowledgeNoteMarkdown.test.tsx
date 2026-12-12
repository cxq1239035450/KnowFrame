/**
 * @file 知识笔记 Markdown 阅读测试
 * @description 验证标题去重、表格、纯文本换行以及站外内容的安全边界，使用真实 Markdown 渲染器。
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { KnowledgeNoteMarkdown } from './KnowledgeNoteMarkdown'

function render(content: string, title?: string): string {
  return renderToStaticMarkup(<KnowledgeNoteMarkdown title={title} content={content} />)
}

describe('知识笔记阅读', () => {
  it('去掉开头的同名一级标题，保留后续章节和表格', () => {
    const html = render(
      '# **行业报告**\n\n## 概述\n\n| 分类 | 数量 |\n| --- | --- |\n| 测试 | 5 |\n\n# 行业报告',
      '行业报告',
    )
    expect(html.match(/行业报告/g)).toHaveLength(1)
    expect(html).toContain('<h2>概述</h2>')
    expect(html).toContain('class="knowledge-note-table"')
    expect(html).toContain('<td>测试</td>')
    expect(render('# 其他章节', '行业报告')).toContain('<h1>其他章节</h1>')
  })
  it('保留纯文本段内换行', () => {
    expect(render('第一行\n第二行')).toContain('第一行\n第二行')
  })
  it('忽略 HTML 和图片请求，不将非网页地址变成链接', () => {
    const html = render(
      [
        '<iframe src="https://example.com/frame"></iframe>',
        '<script>alert(1)</script>',
        '![图片说明](https://example.com/pixel.png)',
        '[邮件](mailto:a@b.test) [本地](/knowledge) [危险](javascript:alert%281%29) [网页](https://example.com/report)',
      ].join('\n\n'),
    )
    expect(html).not.toContain('<iframe')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('pixel.png')
    expect(html).toContain('图片说明')
    expect(html).toContain('邮件 本地 危险')
    expect(html.match(/href=/g)).toHaveLength(1)
    expect(html).toContain('href="https://example.com/report"')
    expect(html).toContain('rel="noopener noreferrer"')
  })
})
