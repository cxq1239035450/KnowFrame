/**
 * @file 视频剪辑页
 * @description 视频创作第三步：按地址中的任务选择镜头版本、校对字幕和声音并合成，合成完成后直接展示成片。页头显示流程进度与唯一的主按钮「查看成片与发布」（合成中禁用）。没有剪辑快照的历史成片仍可独立预览和发布；没有任务时引导去全部任务选择。
 */
import { Button, Result, Skeleton } from 'antd'
import { useNavigate } from 'react-router'
import { PageHeader } from '@/components/PageHeader'
import { useVideoGeneration } from '@/features/video-studio/api/video-studio.api'
import { EditingTask } from '@/features/video-studio/components/EditingTask'
import { NoTaskEmpty } from '@/features/video-studio/components/NoTaskEmpty'
import { VideoWorkflowHeader } from '@/features/video-studio/components/VideoWorkflowHeader'
import { useProductionParams } from '@/features/video-studio/hooks/useProductionParams'
import { editingNextAction } from '@/features/video-studio/task-route'
import { TASK_PICKER_URL } from '@/features/video-studio/video-workflow'
import { getErrorMessage } from '@/lib/request'

export function VideoEditingPage(): React.JSX.Element {
  const { generationId } = useProductionParams()
  const { data, isLoading, error, refetch, isFetching } = useVideoGeneration(generationId)
  const navigate = useNavigate()
  const generation = generationId ? data : undefined
  return (
    <>
      <PageHeader title="视频剪辑" description="选择镜头版本，校对字幕和声音，合成成片。" />
      <VideoWorkflowHeader
        current="edit"
        generation={generation}
        next={generation ? editingNextAction(generation) : undefined}
      />
      {!generationId ? (
        <NoTaskEmpty description="先选择一个已有镜头的任务。" />
      ) : isLoading ? (
        <Skeleton active />
      ) : data ? (
        <EditingTask key={data.id} generation={data} />
      ) : (
        <Result
          status="error"
          title={getErrorMessage(error)}
          extra={[
            <Button key="retry" type="primary" loading={isFetching} onClick={() => void refetch()}>
              重新加载
            </Button>,
            <Button key="list" onClick={() => void navigate(TASK_PICKER_URL)}>
              去全部任务选择
            </Button>,
          ]}
        />
      )}
    </>
  )
}
