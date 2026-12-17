/**
 * @file 脚本创作依据
 * @description 按需展开脚本创作思路、画像、爆款规律和知识库引用，保留来源与版本；写脚本时参考了已审批的审核经验时按 [L1]… 列出。
 */
import { VIDEO_REVIEW_LESSON_GROUP_LABELS, type VideoGeneration } from '@knowframe/shared'
import { Flex, Tag, Tooltip, Typography } from 'antd'
import {
  type CreativeRefKind,
  type CreativeRefView,
  listReferencedSources,
  resolveCreativeRef,
  reviewLessonRef,
} from '../creative-basis'

const REF_COLORS: Record<CreativeRefKind, string> = {
  persona: 'cyan',
  trend: 'magenta',
  knowledge: 'blue',
}

function RefTag({ source }: { source: CreativeRefView }): React.JSX.Element {
  if (!source.citation) {
    return (
      <Tooltip title="这个编号没有对应的参考资料">
        <Tag>{source.ref}</Tag>
      </Tooltip>
    )
  }
  return (
    <Tooltip title={`${source.kindLabel}：${source.citation.title}`}>
      <Tag color={REF_COLORS[source.kind]}>{source.ref}</Tag>
    </Tooltip>
  )
}

function SourceList({ generation }: { generation: VideoGeneration }): React.JSX.Element {
  const sources = listReferencedSources(generation)
  return (
    <Flex vertical gap={4}>
      {sources.map(source => (
        <Flex key={source.ref} gap={6} align="center" wrap>
          <RefTag source={source} />
          <Typography.Text type="secondary">{source.kindLabel}</Typography.Text>
          <Typography.Text>{source.citation?.title}</Typography.Text>
          <Tag>v{source.citation?.version}</Tag>
          {source.citation?.sourceUrl && (
            <Typography.Link href={source.citation.sourceUrl} target="_blank" rel="noreferrer">
              来源
            </Typography.Link>
          )}
        </Flex>
      ))}
      {!generation.personaCitation && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          没有匹配的已审批行业版位画像，受众按平台通用画像编写。
        </Typography.Text>
      )}
      {!generation.trendCitation && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          没有匹配的已审批爆款规律；在情报中心采集爆款内容并审批总结入库后，重新生成脚本即可参考。
        </Typography.Text>
      )}
    </Flex>
  )
}

function ReviewLessonList({ generation }: { generation: VideoGeneration }): React.JSX.Element | null {
  const lessons = generation.reviewLessons
  if (!lessons.length) return null
  return (
    <Flex vertical gap={4}>
      <Typography.Text strong>参考的审核经验：</Typography.Text>
      {lessons.map((lesson, index) => (
        <Flex key={lesson.citation.entryId} gap={6} align="baseline" wrap>
          <Tooltip title={`${lesson.citation.title} v${lesson.citation.version}`}>
            <Tag color="orange">{reviewLessonRef(index)}</Tag>
          </Tooltip>
          <Typography.Text type="secondary">
            {VIDEO_REVIEW_LESSON_GROUP_LABELS[lesson.group]}
          </Typography.Text>
          <Typography.Text style={{ flex: 1, minWidth: 0 }}>{lesson.rule}</Typography.Text>
        </Flex>
      ))}
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        经验只约束写法，不作为产品事实；生成前审核按同一批经验核对是否重犯。
      </Typography.Text>
    </Flex>
  )
}
function CreativeBasis({ generation }: { generation: VideoGeneration }): React.JSX.Element {
  const basis = generation.creativeBasis
  if (!basis) {
    return <Typography.Text type="secondary">Agent 没有给出创作依据</Typography.Text>
  }
  return (
    <Flex vertical gap={6}>
      <Typography.Text>
        <Typography.Text strong>开场钩子：</Typography.Text>
        {basis.hookPattern || '—'}
      </Typography.Text>
      <Typography.Paragraph style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
        <Typography.Text strong>创作思路：</Typography.Text>
        {basis.rationale || '—'}
      </Typography.Paragraph>
      <Flex gap={4} align="center" wrap>
        <Typography.Text strong>借鉴资料：</Typography.Text>
        {basis.refs.length > 0 ? (
          basis.refs.map(ref => <RefTag key={ref} source={resolveCreativeRef(generation, ref)} />)
        ) : (
          <Typography.Text type="secondary">无</Typography.Text>
        )}
      </Flex>
    </Flex>
  )
}

export function ScriptKnowledgePanel({
  generation,
}: {
  generation: VideoGeneration
}): React.JSX.Element {
  return (
    <Flex vertical gap={16}>
      <CreativeBasis generation={generation} />
      <SourceList generation={generation} />
      <ReviewLessonList generation={generation} />
    </Flex>
  )
}
