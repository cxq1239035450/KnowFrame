/**
 * @file 脚本与提示词面板
 * @description 展示脚本、任务进度、失败重试和创作依据。发布文案只在独立脚本页面展示，分镜审核和镜头生成由生产页负责。
 */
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
import { useCanvasSurface } from '../canvas/canvas-surface'
import { useElapsedSeconds } from '../hooks/useElapsedSeconds'
import { scriptNextHint } from '../task-route'
import { GenerationStatusTag } from './GenerationStatusTag'
import { PublishCopyCard } from './PublishCopyCard'
import { ScriptActions } from './ScriptActions'
import { ScriptKnowledgePanel } from './ScriptKnowledgePanel'
import { ScriptPreview } from './ScriptPreview'

export function GenerationPanel({ generationId }: { generationId: string }): React.JSX.Element {
  const canvas = useCanvasSurface()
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
              key: 'basis',
              label: '创作依据',
              children: <ScriptKnowledgePanel generation={generation} />,
            },
            ...(canvas
              ? []
              : [
                  {
                    key: 'copy',
                    label: '发布文案',
                    children: <PublishCopyCard generation={generation} />,
                  },
                ]),
          ]}
        />
      )}
    </Flex>,
    fullScript && !generation.running ? scriptNextHint(generation) : undefined,
  )
}
