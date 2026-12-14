/**
 * @file 视频生成页
 * @description 视频创作第二步：按地址中的任务确认素材、核对分镜、审核并生成镜头。页头显示流程进度与「切换任务」；本页的主按钮在阶段操作栏中，随状态变为确认素材、提交分镜审核、查看生成计划、查看进度或「进入视频剪辑」，跳转不会提交付费生成。没有任务时引导去全部任务选择。
 */
import { Button, Flex, Result, Skeleton } from 'antd'
import { useNavigate } from 'react-router'
import { HelpTip } from '@/components/HelpTip'
import { NoticeAlert } from '@/components/NoticeAlert'
import { PageHeader } from '@/components/PageHeader'
import { ApiError, getErrorMessage } from '@/lib/request'
import { useVideoGeneration } from '@/features/video-studio/api/video-studio.api'
import { NoTaskEmpty } from '@/features/video-studio/components/NoTaskEmpty'
import { ProductionVideoPanel } from '@/features/video-studio/components/ProductionVideoPanel'
import { VideoWorkflowHeader } from '@/features/video-studio/components/VideoWorkflowHeader'
import { useProductionParams } from '@/features/video-studio/hooks/useProductionParams'
import { TASK_PICKER_URL, videoWorkflowUrl } from '@/features/video-studio/video-workflow'

export function VideoProductionPage(): React.JSX.Element {
  const { generationId } = useProductionParams()
  const navigate = useNavigate()
  const { data: generation, isLoading, error, refetch } = useVideoGeneration(generationId)

  const body = (): React.ReactNode => {
    if (!generationId) return <NoTaskEmpty description="先选择一个已有脚本的任务。" />
    if (isLoading) return <Skeleton active paragraph={{ rows: 8 }} />
    if (!generation) {
      const notFound = error instanceof ApiError && (error.status === 404 || error.status === 400)
      return (
        <Result
          status={notFound ? '404' : 'error'}
          extra={
            notFound ? (
              <Button onClick={() => void navigate(TASK_PICKER_URL)}>去全部任务选择</Button>
            ) : (
              <Button onClick={() => void refetch()}>重试</Button>
            )
          }
          title={notFound ? '生成记录不存在' : getErrorMessage(error)}
        />
      )
    }
    return (
      <Flex vertical gap={16}>
        <NoticeAlert
          items={[
            error && {
              kind: 'error',
              title: getErrorMessage(error),
              action: <Button onClick={() => void refetch()}>重新加载</Button>,
            },
          ]}
        />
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
        title="视频生成"
        description={
          <>
            确认素材和分镜，审核通过后生成镜头。{' '}
            <HelpTip title="提交分镜审核不会计费；生成计划会列出复用与新增的片段和计费秒数，只有在确认窗口中提交才会生成付费视频。" />
          </>
        }
      />
      <VideoWorkflowHeader current="clips" generation={generationId ? generation : undefined} />
      {body()}
    </>
  )
}
