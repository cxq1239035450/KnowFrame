/**
 * @file 剪辑任务工作区
 * @description 视频剪辑页选中任务后的内容：一条最重要的提示（加载错误 > 失败 > 中断 > 进度，失败或中断时给出返回上一步重试的入口）、最新成片预览与发布、可编辑的镜头与字幕。发布成功后可前往成片与发布页查看记录。
 */
import {
  VideoGenerationStage,
  VideoGenerationStatus,
  type VideoGeneration,
} from '@knowframe/shared'
import { Button, Flex, Skeleton } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { NoticeAlert } from '@/components/NoticeAlert'
import { getErrorMessage } from '@/lib/request'
import { useVideoClips } from '../api/video-studio.api'
import { getFailureText, getProgressText } from '../generation-status'
import { useElapsedSeconds } from '../hooks/useElapsedSeconds'
import { sourceSlots } from '../video-edit'
import { editVersion } from '../video-edit-draft'
import { publicationsUrl, videoWorkflowUrl } from '../video-workflow'
import { PublishRenderModal, type PublishTarget } from './PublishRenderModal'
import { RenderResultCard } from './RenderResultCard'
import { VideoEditPanel } from './VideoEditPanel'

export function EditingTask({ generation: g }: { generation: VideoGeneration }): React.JSX.Element {
  const { data, isLoading, error, refetch, isFetching } = useVideoClips(g.id, g.running, g.attempt)
  const navigate = useNavigate()
  const [publishing, setPublishing] = useState<PublishTarget>()
  const waited = useElapsedSeconds(g.updatedAt, g.running)
  const progress = getProgressText(g, undefined, waited)
  const failure = getFailureText(g)
  const hasSources = Boolean(data && sourceSlots(g, data).some(s => s.versions.length))
  const failedScript =
    g.failedStage === VideoGenerationStage.SCRIPT || g.status === VideoGenerationStatus.SCRIPTING
  const failedClips =
    g.failedStage === VideoGenerationStage.VIDEO || g.status === VideoGenerationStatus.RENDERING
  const recovery =
    hasSources && !g.running && (failedScript || failedClips) ? (
      <Button
        onClick={() => void navigate(videoWorkflowUrl(failedScript ? 'script' : 'clips', g.id))}
      >
        {failedScript ? '返回脚本重试' : '返回镜头重试'}
      </Button>
    ) : undefined
  const refresh = (): void => {
    void refetch()
  }
  return (
    <Flex vertical gap={12}>
      <NoticeAlert
        items={[
          error && {
            kind: 'error',
            title: getErrorMessage(error),
            action: (
              <Button loading={isFetching} onClick={refresh}>
                重试加载镜头
              </Button>
            ),
          },
          failure && { kind: 'failure', title: failure, action: recovery },
          progress && {
            kind: g.interrupted ? 'interrupted' : 'progress',
            title: progress,
            action: recovery,
            help: g.running ? '可以离开此页，任务仍会在后台继续。' : undefined,
          },
        ]}
      />
      {g.renderId && (
        <RenderResultCard
          key={g.renderId}
          generation={g}
          finished={g.status === VideoGenerationStatus.RENDERED}
          editable={hasSources}
          onPublish={() =>
            g.renderId &&
            setPublishing({
              renderId: g.renderId,
              title: g.title?.trim() || '未命名视频',
              generationId: g.id,
            })
          }
        />
      )}
      {publishing && (
        <PublishRenderModal
          target={publishing}
          onClose={() => setPublishing(undefined)}
          onViewPublications={renderId => {
            setPublishing(undefined)
            void navigate(publicationsUrl(renderId, g.id))
          }}
        />
      )}
      {!g.running &&
        (isLoading ? (
          <Skeleton active />
        ) : (
          data && (
            <VideoEditPanel key={editVersion(g)} generation={g} clips={data} onRefresh={refresh} />
          )
        ))}
    </Flex>
  )
}
