/**
 * @file 脚本与提示词面板
 * @description 脚本创作页的当前成果：任务状态、只读脚本与修改操作、审核建议、创作依据和发布文案。同一时间只显示一条最重要的提示；下一步按钮由页头统一提供，镜头生成、剪辑与发布由各自页面负责。
 */
import { BotReviewStatus } from '@knowframe/shared'
import { Button, Card, Flex, Result, Skeleton, Tabs } from 'antd'
import { HelpTip } from '@/components/HelpTip'
import { NoticeAlert } from '@/components/NoticeAlert'
import { ApiError, getErrorMessage } from '@/lib/request'
import { useVideoGeneration, useVideoStudioMeta } from '../api/video-studio.api'
import {
  getFailureText,
  getGenerationActions,
  getProgressText,
  hasGeneratedScript,
} from '../generation-status'
import { useElapsedSeconds } from '../hooks/useElapsedSeconds'
import { scriptNextHint } from '../task-route'
import { GenerationStatusTag } from './GenerationStatusTag'
import { PublishCopyCard } from './PublishCopyCard'
import { ScriptActions } from './ScriptActions'
import { ScriptKnowledgePanel } from './ScriptKnowledgePanel'
import { ScriptPreview } from './ScriptPreview'

export function GenerationPanel({ generationId }: { generationId: string }): React.JSX.Element {
  const { data: generation, isLoading, error, refetch } = useVideoGeneration(generationId)
  const { data: meta } = useVideoStudioMeta()
  const waited = useElapsedSeconds(generation?.updatedAt, Boolean(generation?.running))

  const header = (body: React.ReactNode, help?: string): React.JSX.Element => (
    <Card
      className="video-script-panel"
      size="small"
      title={
        <Flex align="center" gap={8}>
          脚本与分镜
          {generation && <GenerationStatusTag generation={generation} />}
          {help && <HelpTip title={help} />}
        </Flex>
      }
    >
      {body}
    </Card>
  )

  if (isLoading) return header(<Skeleton active paragraph={{ rows: 6 }} />)
  if (!generation) {
    const notFound = error instanceof ApiError && (error.status === 404 || error.status === 400)
    return header(
      <Result
        status={notFound ? '404' : 'error'}
        extra={<Button onClick={() => void refetch()}>重新加载</Button>}
        title={notFound ? '生成记录不存在' : getErrorMessage(error)}
      />,
    )
  }

  const actions = getGenerationActions(generation)
  const progress = getProgressText(generation, meta, waited)
  const failure = getFailureText(generation)
  const { scriptReview } = generation
  const reviewLabel = scriptReview.running
    ? '正在审核'
    : scriptReview.status === BotReviewStatus.FAILED
      ? '审核失败'
      : scriptReview.scorecard?.issues.length
        ? '审核建议 (' + scriptReview.scorecard.issues.length + ')'
        : '脚本审核'
  const fullScript = hasGeneratedScript(generation)

  return header(
    <Flex vertical gap={12}>
      <NoticeAlert
        items={[
          error && { kind: 'error', title: `刷新状态失败：${getErrorMessage(error)}` },
          failure && { kind: 'failure', title: failure },
          progress && {
            kind: generation.interrupted ? 'interrupted' : 'progress',
            title: progress,
          },
        ]}
      />
      {!fullScript && actions.visible && <ScriptActions generation={generation} />}
      {fullScript && (
        <Tabs
          size="small"
          items={[
            {
              key: 'preview',
              label: '脚本内容',
              children: <ScriptPreview generation={generation} />,
            },
            {
              key: 'review',
              label: reviewLabel,
              children: <ScriptActions generation={generation} />,
            },
            {
              key: 'basis',
              label: '创作依据',
              children: <ScriptKnowledgePanel generation={generation} />,
            },
            {
              key: 'copy',
              label: '发布文案',
              children: <PublishCopyCard generation={generation} />,
            },
          ]}
        />
      )}
    </Flex>,
    fullScript && !generation.running ? scriptNextHint(generation) : undefined,
  )
}
