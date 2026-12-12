/**
 * @file 脚本与提示词面板
 * @description 展示任务状态、只读脚本与修改操作、创作依据、发布文案与成片。生成镜头和视频剪辑由独立页面负责。
 */
import { Alert, Button, Card, Flex, Result, Skeleton, Typography } from 'antd'
import { useState } from 'react'
import { VideoPlayer } from '@/components/VideoPlayer'
import { ApiError, getErrorMessage } from '@/lib/request'
import { useVideoGeneration, useVideoStudioMeta } from '../api/video-studio.api'
import {
  getFailureText,
  getGenerationActions,
  getProgressText,
  hasGeneratedScript,
} from '../generation-status'
import { useElapsedSeconds } from '../hooks/useElapsedSeconds'
import { GenerationStatusTag } from './GenerationStatusTag'
import { PublishCopyCard } from './PublishCopyCard'
import { type PublishTarget, PublishRenderModal } from './PublishRenderModal'
import { ScriptActions } from './ScriptActions'
import { ScriptKnowledgePanel } from './ScriptKnowledgePanel'
import { ScriptPreview } from './ScriptPreview'

interface GenerationPanelProps {
  generationId: string
  onViewPublications: (renderId: string) => void
  onProduce: (generationId: string) => void
}

export function GenerationPanel({
  generationId,
  onViewPublications,
  onProduce,
}: GenerationPanelProps): React.JSX.Element {
  const { data: generation, isLoading, error } = useVideoGeneration(generationId)
  const { data: meta } = useVideoStudioMeta()
  const waited = useElapsedSeconds(generation?.updatedAt, Boolean(generation?.running))
  const [publishing, setPublishing] = useState<PublishTarget>()

  const header = (body: React.ReactNode, extra?: React.ReactNode): React.JSX.Element => (
    <Card title="脚本与提示词" size="small" extra={extra}>
      {body}
    </Card>
  )

  if (isLoading) return header(<Skeleton active paragraph={{ rows: 6 }} />)
  if (!generation) {
    const notFound = error instanceof ApiError && (error.status === 404 || error.status === 400)
    return header(
      <Result
        status={notFound ? '404' : 'error'}
        title={notFound ? '生成记录不存在' : getErrorMessage(error)}
      />,
    )
  }

  const actions = getGenerationActions(generation)
  const progress = getProgressText(generation, meta, waited)
  const failure = getFailureText(generation)
  const { videoUrl, renderId } = generation

  return header(
    <Flex vertical gap={12}>
      {error && <Alert type="warning" showIcon title={`刷新状态失败：${getErrorMessage(error)}`} />}
      {progress && (
        <Alert type={generation.interrupted ? 'warning' : 'info'} showIcon title={progress} />
      )}
      {failure && <Alert type="error" showIcon title={failure} />}
      {hasGeneratedScript(generation) && <ScriptPreview generation={generation} />}
      {actions.visible && (
        <ScriptActions generation={generation} actions={actions} onProduce={onProduce} />
      )}
      {hasGeneratedScript(generation) && <ScriptKnowledgePanel generation={generation} />}
      {hasGeneratedScript(generation) && <PublishCopyCard generation={generation} />}
      {videoUrl && renderId && !generation.running && (
        <Flex vertical gap={8}>
          <Typography.Title level={5} style={{ margin: '8px 0 0' }}>
            {generation.revisedTarget ? '上次成片（尚未应用本次优化）' : '成片预览'}
          </Typography.Title>
          {/* 媒体片段让浏览器先绘制首帧（参考图片），而不是黑屏 */}
          <VideoPlayer src={`${videoUrl}#t=0.05`} />
          <Flex gap={8}>
            <Button
              type="primary"
              onClick={() =>
                setPublishing({
                  renderId,
                  title: generation.title?.trim() || '未命名视频',
                  generationId: generation.id,
                })
              }
            >
              发布到社媒平台
            </Button>
          </Flex>
          <PublishRenderModal
            target={publishing}
            onClose={() => setPublishing(undefined)}
            onViewPublications={id => {
              setPublishing(undefined)
              onViewPublications(id)
            }}
          />
        </Flex>
      )}
    </Flex>,
    <GenerationStatusTag generation={generation} />,
  )
}
