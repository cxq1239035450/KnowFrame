/**
 * @file 知识笔记 Markdown 阅读器
 * @description 按需解析 GFM 表格和常用排版，忽略原始 HTML，保留图片替代文本。只有绝对网页链接可以点击，笔记不会自动加载外部资源。
 */
import Markdown, { type Components, type ExtraProps } from 'react-markdown'
import remarkGfm from 'remark-gfm'

type ElementNode = NonNullable<ExtraProps['node']>

function headingText(element: ElementNode): string {
  return element.children
    .map(child => {
      if (child.type === 'text') return child.value
      return child.type === 'element' ? headingText(child) : ''
    })
    .join('')
}

const components: Components = {
  a: ({ href, children }) =>
    href ? (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ) : (
      <>{children}</>
    ),
  img: ({ alt }) => <span className="knowledge-note-image-alt">{alt || '图片'}</span>,
  table: ({ children }) => (
    <div className="knowledge-note-table" tabIndex={0} role="region" aria-label="笔记表格">
      <table>{children}</table>
    </div>
  ),
}

export function KnowledgeNoteMarkdown({
  content,
  title,
}: {
  content: string
  title?: string
}): React.JSX.Element {
  return (
    <div className="knowledge-note-markdown">
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        components={components}
        urlTransform={(url, key) =>
          key === 'href' && /^https?:\/\//i.test(url) && URL.canParse(url) ? url : null
        }
        allowElement={(node, index, parent) => {
          // 入库内容常自带一级标题，只去掉正文开头与抽屉标题相同的那一项。
          if (!title || parent?.type !== 'root' || index !== 0 || node.tagName !== 'h1') return true
          return headingText(node).trim() !== title.trim()
        }}
      >
        {content}
      </Markdown>
    </div>
  )
}
