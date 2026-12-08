/**
 * @file 脚本与提示词面板
 * @description “2. 脚本与提示词”：展示选中生成任务的状态、素材、行业与引擎信息、进度/中断/失败提示、创作依据、参考资料与脚本 bot 校验、脚本编辑区、发布文案与 Hashtag、成片预览与发布到社媒平台；任务执行中或脚本校验未结束时由 hook 自动轮询。
 */
import { Alert, Button, Card, Empty, Flex, Image, Result, Spin, Typography } from 'antd'
import { useState } from 'react'
import { VideoPlayer } from '@/components/VideoPlayer'
import { formatDateTime } from '@/lib/format'
import { ApiError, getErrorMessage } from '@/lib/request'
import { useIndustryTopics, useVideoGeneration, useVideoStudioMeta } from '../api/video-studio.api'
import {
  describeGenerationSource,
  getFailureText,
  getGenerationActions,
  getProgressText,
  hasGeneratedScript,
  resolveEngineLabel,
} from '../generation-status'
import { useElapsedSeconds } from '../hooks/useElapsedSeconds'
import { formatPublishLabel } from '../publish-options'
import { GenerationEditor } from './GenerationEditor'
import { GenerationStatusTag } from './GenerationStatusTag'
import { PublishCopyCard } from './PublishCopyCard'
import { type PublishTarget, PublishRenderModal } from './PublishRenderModal'
import { ScriptKnowledgePanel } from './ScriptKnowledgePanel'

interface GenerationPanelProps {
  generationId: string | undefined
  onRate: (renderId: string) => void
  onViewPublications: (renderId: string) => void
}

export function GenerationPanel({
  generationId,
  onRate,
  onViewPublications,
}: GenerationPanelProps): React.JSX.Element {
  const { data: generation, isLoading, error } = useVideoGeneration(generationId)
  const { data: meta } = useVideoStudioMeta()
  const { data: topics } = useIndustryTopics()
  const waited = useElapsedSeconds(generation?.updatedAt, Boolean(generation?.running))
  const [publishing, setPublishing] = useState<PublishTarget>()

  const header = (body: React.ReactNode, extra?: React.ReactNode): React.JSX.Element => (
    <Card title="2. 脚本与提示词" size="small" extra={extra}>
      {body}
    </Card>
  )

  if (!generationId) {
    return header(<Empty description="在左侧提交素材，或从下方“生成记录”打开一条。" />)
  }
  if (isLoading) return header(<Spin />)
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
  const renderEngine = generation.renderEngine
    ? resolveEngineLabel(generation.renderEngine, meta?.renderEngine)
    : undefined
  const { videoUrl, renderId } = generation
  const topicName = generation.topicId
    ? (topics?.items.find(topic => topic.id === generation.topicId)?.name ?? '已删除的行业')
    : '通用'

  return header(
    <Flex vertical gap={12}>
      <Flex gap={12} align="flex-start">
        {generation.imageUrl && (
          <Image src={generation.imageUrl} alt="参考图片" width={64} style={{ borderRadius: 6 }} />
        )}
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          平台：{formatPublishLabel(generation, true)} · 行业：{topicName} ·{' '}
          {generation.durationSec} 秒 · {generation.aspectRatio}
          {renderEngine ? ` · 渲染：${renderEngine}` : ''} · {describeGenerationSource(generation)}{' '}
          · 创建于 {formatDateTime(generation.createdAt)}
        </Typography.Text>
      </Flex>
      {error && <Alert type="warning" showIcon title={`刷新状态失败：${getErrorMessage(error)}`} />}
      {progress && (
        <Alert type={generation.interrupted ? 'warning' : 'info'} showIcon title={progress} />
      )}
      {failure && <Alert type="error" showIcon title={failure} />}
      {hasGeneratedScript(generation) && <ScriptKnowledgePanel generation={generation} />}
      {actions.visible && (
        <GenerationEditor
          key={`${generation.id}|${generation.updatedAt}`}
          generation={generation}
          actions={actions}
        />
      )}
      {hasGeneratedScript(generation) && <PublishCopyCard generation={generation} />}
      {videoUrl && renderId && !generation.running && (
        <Flex vertical gap={8}>
          <Typography.Title level={5} style={{ margin: '8px 0 0' }}>
            3. 视频
          </Typography.Title>
          {/* 媒体片段让浏览器先绘制首帧（参考图片），而不是黑屏 */}
          <VideoPlayer src={`${videoUrl}#t=0.05`} />
          <Flex gap={8}>
            <Button type="primary" onClick={() => onRate(renderId)}>
              去打分
            </Button>
            <Button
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
