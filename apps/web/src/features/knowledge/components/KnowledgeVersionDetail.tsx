/**
 * @file 知识版本阅读详情
 * @description 展示选定版本的引用、来源、证据和原始元数据。按需加载 Markdown 阅读组件，原文模式始终直接显示纯文本。
 */
import { LinkOutlined } from '@ant-design/icons'
import type { KnowledgeVersion } from '@knowframe/shared'
import { Collapse, Typography } from 'antd'
import { lazy, Suspense } from 'react'
import { formatDateTime } from '@/lib/format'
import { EMPTY_TEXT, extractProvenance } from '../knowledge-entry'

const NoteMarkdown = lazy(() =>
  import('./KnowledgeNoteMarkdown').then(module => ({ default: module.KnowledgeNoteMarkdown })),
)

function SourceLink({ url }: { url: string }): React.JSX.Element {
  if (!/^https?:\/\//i.test(url)) return <span>{url}</span>
  return (
    <Typography.Link href={url} target="_blank" rel="noopener noreferrer">
      <LinkOutlined /> {url}
    </Typography.Link>
  )
}

export function KnowledgeVersionDetail({
  version,
  title,
  showSource = false,
}: {
  version: KnowledgeVersion
  title?: string
  showSource?: boolean
}): React.JSX.Element {
  const source = <div className="knowledge-note-content">{version.content}</div>
  const { assessmentScore, scorecard, evidence } = extractProvenance(version.metadata)
  return (
    <>
      <dl className="knowledge-note-properties">
        <dt>引用依据</dt>
        <dd>
          <Typography.Text
            copyable={{
              text: version.entryId + '@v' + version.version,
              tooltips: ['复制版本引用', '引用已复制'],
            }}
          >
            条目 {version.entryId.slice(0, 8)} · 第 {version.version} 版
          </Typography.Text>
        </dd>
        <dt>原始来源</dt>
        <dd>{version.sourceUrl ? <SourceLink url={version.sourceUrl} /> : EMPTY_TEXT}</dd>
        <dt>写入时间</dt>
        <dd>
          <time dateTime={version.createdAt}>{formatDateTime(version.createdAt)}</time>
        </dd>
        {assessmentScore !== undefined && (
          <>
            <dt>入库评估</dt>
            <dd>{assessmentScore} 分</dd>
          </>
        )}
        {scorecard && (
          <>
            <dt>Bot 校验</dt>
            <dd>
              {scorecard.verdictLabel} · {scorecard.score} 分
            </dd>
          </>
        )}
      </dl>
      {showSource ? (
        source
      ) : (
        <Suspense fallback={source}>
          <NoteMarkdown content={version.content} title={title} />
        </Suspense>
      )}
      {evidence.length > 0 && (
        <section className="knowledge-note-evidence">
          <h2>参考证据（{evidence.length}）</h2>
          <ol>
            {evidence.map((item, index) => (
              <li key={index}>
                <SourceLink url={item.url} />
                {item.note && <p>{item.note}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}
      {version.metadata && (
        <Collapse
          size="small"
          ghost
          className="knowledge-note-metadata"
          items={[
            {
              key: 'metadata',
              label: '原始元数据',
              children: <pre>{JSON.stringify(version.metadata, null, 2)}</pre>,
            },
          ]}
        />
      )}
    </>
  )
}
