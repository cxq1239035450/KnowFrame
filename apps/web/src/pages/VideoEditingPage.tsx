/**
 * @file 视频剪辑页
 * @description 从任务列表或镜头页进入剪辑。展示素材、字幕轨和合成进度，支持预览与发布上次合成的成片。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { Alert, Button, Collapse, Flex, Result, Skeleton } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { VIDEO_STUDIO_PATH } from '@/app/navigation'
import { PageHeader } from '@/components/PageHeader'
import { VideoPlayer } from '@/components/VideoPlayer'
import { useVideoClips, useVideoGeneration } from '@/features/video-studio/api/video-studio.api'
import { ProductionGenerationPicker } from '@/features/video-studio/components/ProductionGenerationPicker'
import {
  PublishRenderModal,
  type PublishTarget,
} from '@/features/video-studio/components/PublishRenderModal'
import { VideoEditPanel } from '@/features/video-studio/components/VideoEditPanel'
import { getFailureText, getProgressText } from '@/features/video-studio/generation-status'
import { useProductionParams } from '@/features/video-studio/hooks/useProductionParams'
import { useElapsedSeconds } from '@/features/video-studio/hooks/useElapsedSeconds'
import { getErrorMessage } from '@/lib/request'
import { VideoWorkflowNav } from '@/features/video-studio/components/VideoWorkflowNav'
import { RecentVideoTasks } from '@/features/video-studio/components/RecentVideoTasks'

function EditingTask({ generation: g }: { generation: VideoGeneration }): React.JSX.Element {
  const { data, isLoading, error } = useVideoClips(g.id, g.running, g.attempt)
  const navigate = useNavigate()
  const [publishing, setPublishing] = useState<PublishTarget>()
  const waited = useElapsedSeconds(g.updatedAt, g.running)
  const progress = getProgressText(g, undefined, waited)
  const failure = getFailureText(g)
  return (
    <Flex vertical gap={16}>
      {progress && <Alert showIcon type={g.interrupted ? 'warning' : 'info'} title={progress} />}
      {failure && <Alert showIcon type="error" title={failure} />}
      {g.videoUrl && g.renderId && (
        <Collapse
          size="small"
          items={[
            {
              key: 'result',
              label: '预览上次合成结果',
              extra: (
                <Button
                  type="link"
                  size="small"
                  onClick={event => {
                    event.stopPropagation()
                    if (g.renderId)
                      setPublishing({
                        renderId: g.renderId,
                        title: g.title?.trim() || '未命名视频',
                        generationId: g.id,
                      })
                  }}
                >
                  发布成片
                </Button>
              ),
              children: <VideoPlayer src={g.videoUrl} />,
            },
          ]}
          destroyOnHidden
        />
      )}
      {publishing && (
        <PublishRenderModal
          target={publishing}
          onClose={() => setPublishing(undefined)}
          onViewPublications={renderId => {
            setPublishing(undefined)
            void navigate(
              `${VIDEO_STUDIO_PATH}?tab=publish&publishRender=${renderId}&generation=${g.id}`,
            )
          }}
        />
      )}
      {error && <Alert type="error" title={getErrorMessage(error)} />}
      {isLoading ? (
        <Skeleton active />
      ) : (
        data &&
        !g.running && <VideoEditPanel key={g.id + '-' + g.attempt} generation={g} clips={data} />
      )}
    </Flex>
  )
}

export function VideoEditingPage(): React.JSX.Element {
  const { generationId, openGeneration } = useProductionParams()
  const { data, isLoading, error } = useVideoGeneration(generationId)
  return (
    <>
      <PageHeader
        title="视频剪辑"
        description="选择镜头版本，校对字幕和原声，合成后预览成片。"
        extra={<VideoWorkflowNav current="edit" generationId={generationId} />}
      />
      <ProductionGenerationPicker
        step="edit"
        generation={data}
        generationId={generationId}
        onChange={openGeneration}
      />
      {!generationId ? (
        <RecentVideoTasks step="edit" open={openGeneration} />
      ) : isLoading ? (
        <Skeleton active />
      ) : data ? (
        <EditingTask generation={data} />
      ) : (
        <Result status="error" title={getErrorMessage(error)} />
      )}
    </>
  )
}
