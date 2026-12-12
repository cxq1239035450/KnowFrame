/**
 * @file 生成视频页
 * @description 从最近脚本或任务选择器进入镜头制作，并排准备三视图和参考图，完成后转到同一任务的剪辑页。
 */
import { Flex, Result, Skeleton } from 'antd'
import { useNavigate } from 'react-router'
import { PageHeader } from '@/components/PageHeader'
import { ApiError, getErrorMessage } from '@/lib/request'
import { VideoWorkflowNav } from '@/features/video-studio/components/VideoWorkflowNav'
import { RecentVideoTasks } from '@/features/video-studio/components/RecentVideoTasks'
import { videoWorkflowUrl } from '@/features/video-studio/video-workflow'
import { useVideoGeneration } from '@/features/video-studio/api/video-studio.api'
import { ProductionGenerationPicker } from '@/features/video-studio/components/ProductionGenerationPicker'
import { ProductionVideoPanel } from '@/features/video-studio/components/ProductionVideoPanel'
import { ProductViewsPanel } from '@/features/video-studio/components/ProductViewsPanel'
import { ReferenceImagesPanel } from '@/features/video-studio/components/ReferenceImagesPanel'
import { useProductionParams } from '@/features/video-studio/hooks/useProductionParams'

export function VideoProductionPage(): React.JSX.Element {
  const { generationId, openGeneration } = useProductionParams()
  const navigate = useNavigate()
  const { data: generation, isLoading, error } = useVideoGeneration(generationId)

  const body = (): React.ReactNode => {
    if (!generationId) {
      return <RecentVideoTasks step="clips" open={openGeneration} />
    }
    if (isLoading) return <Skeleton active paragraph={{ rows: 8 }} />
    if (!generation) {
      const notFound = error instanceof ApiError && (error.status === 404 || error.status === 400)
      return (
        <Result
          status={notFound ? '404' : 'error'}
          title={notFound ? '生成记录不存在' : getErrorMessage(error)}
        />
      )
    }
    return (
      <Flex vertical gap={16}>
        <div className="video-sheet-grid" id="production-assets">
          <ProductViewsPanel generation={generation} />
          <ReferenceImagesPanel generation={generation} />
        </div>
        <ProductionVideoPanel
          generation={generation}
          onEdit={() => void navigate(videoWorkflowUrl('edit', generation.id))}
          onBackToScript={id => void navigate(videoWorkflowUrl('script', id))}
        />
      </Flex>
    )
  }

  return (
    <>
      <PageHeader
        title="生成视频"
        description="确认素材、编辑分镜，完成 Bot 审核后再生成镜头。"
        extra={<VideoWorkflowNav current="clips" generationId={generationId} />}
      />
      <ProductionGenerationPicker
        step="clips"
        generation={generation}
        generationId={generationId}
        onChange={openGeneration}
      />
      {body()}
    </>
  )
}
