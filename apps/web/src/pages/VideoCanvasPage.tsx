/**
 * @file 视频生成工作台页
 * @description 以全屏四列无限画布（资产 → 分段 → 审核与镜头 → 合成预览）集中展示地址中任务的生成全貌；聚焦分镜生成、版本选择与简单合成，剪辑和发布留在独立页面。没有任务时直接在本页新建脚本（表单填写或对话创建），创建后进入该任务的工作台；加载或出错时也保留退出入口。
 */
import { Button, Flex, Result, Skeleton } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useWorkspace } from '@/lib/workspace-context'
import { ApiError, getErrorMessage } from '@/lib/request'
import { useVideoGeneration } from '@/features/video-studio/api/video-studio.api'
import { CanvasExitButton } from '@/features/video-studio/canvas/CanvasExitButton'
import { CanvasWorkbench } from '@/features/video-studio/canvas/CanvasWorkbench'
import { ScriptCreateSwitch } from '@/features/video-studio/components/ScriptCreateSwitch'
import { useProductionParams } from '@/features/video-studio/hooks/useProductionParams'
import { TASK_PICKER_URL } from '@/features/video-studio/video-workflow'
import { loadCreateMode, saveCreateMode } from '@/features/video-studio/video-brief-view'
import { VIDEO_CANVAS_PATH } from '@/app/navigation'

export function VideoCanvasPage(): React.JSX.Element {
  const { current } = useWorkspace()
  const { generationId } = useProductionParams()
  const navigate = useNavigate()
  const { data: generation, isLoading, error, refetch } = useVideoGeneration(generationId)
  const [createMode, setCreateMode] = useState(loadCreateMode)

  if (generationId && generation)
    return <CanvasWorkbench key={current.id + generation.id} generation={generation} />

  const fallback = (): React.ReactNode => {
    if (!generationId)
      return (
        <ScriptCreateSwitch
          mode={createMode}
          onModeChange={mode => {
            setCreateMode(mode)
            saveCreateMode(mode)
          }}
          onCreated={created => void navigate(`${VIDEO_CANVAS_PATH}?generation=${created.id}`)}
        />
      )
    if (isLoading) return <Skeleton active paragraph={{ rows: 10 }} />
    const notFound = error instanceof ApiError && (error.status === 404 || error.status === 400)
    return (
      <Result
        status={notFound ? '404' : 'error'}
        title={notFound ? '生成记录不存在' : getErrorMessage(error)}
        extra={
          notFound ? (
            <Button onClick={() => void navigate(TASK_PICKER_URL)}>去全部任务选择</Button>
          ) : (
            <Button onClick={() => void refetch()}>重试</Button>
          )
        }
      />
    )
  }

  // 工作台全屏打开时没有侧栏和顶部栏，空、加载和错误状态也要给出退出入口
  return (
    <Flex vertical gap={12}>
      <Flex justify="flex-end">
        <CanvasExitButton generationId={generationId} />
      </Flex>
      {fallback()}
    </Flex>
  )
}
