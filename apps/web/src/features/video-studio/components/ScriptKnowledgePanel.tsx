/**
 * @file 创作依据、参考资料与 bot 校验
 * @description 在脚本面板中展示 Agent 给出的创作依据（开场钩子模式、创作思路、借鉴的资料编号）、写脚本时参考的行业版位画像 [P1]、爆款规律 [T1] 与知识库资料 [K1]…（标题、版本、来源链接），以及 bot 对脚本的评分表，可重新校验；校验进行中由生成任务的轮询刷新。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { App, Card, Flex, Tag, Tooltip, Typography } from 'antd'
import { ScorecardCard } from '@/components/ScorecardCard'
import { getErrorMessage } from '@/lib/request'
import { useRetryScriptReview } from '../api/video-studio.api'
import {
  type CreativeRefKind,
  type CreativeRefView,
  listReferencedSources,
  resolveCreativeRef,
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
  const { message } = App.useApp()
  const retry = useRetryScriptReview()
  const sourceCount = listReferencedSources(generation).length

  const handleRetry = async (): Promise<void> => {
    try {
      await retry.mutateAsync(generation.id)
      message.success('已重新提交 bot 校验')
    } catch (error) {
      message.error(`提交失败：${getErrorMessage(error)}`)
    }
  }

  return (
    <Flex vertical gap={12}>
      <Card size="small" title="创作依据">
        <Flex vertical gap={12}>
          <CreativeBasis generation={generation} />
          <Typography.Text strong>参考资料（{sourceCount}）</Typography.Text>
          <SourceList generation={generation} />
        </Flex>
      </Card>
      <ScorecardCard
        review={generation.scriptReview}
        subject="video-script"
        retrying={retry.isPending}
        onRetry={generation.running ? undefined : () => void handleRetry()}
      />
    </Flex>
  )
}
