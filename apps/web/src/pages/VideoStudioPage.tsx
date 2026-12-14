/**
 * @file 脚本创作页
 * @description 视频创作第一步：没有选中任务时显示新建表单（可由视频分析或地址中的 brief 创作文案预填），选中任务时显示脚本成果与创作素材；页头显示流程进度和唯一的主按钮「进入视频生成」。全部任务收在抽屉里，是切换任务的唯一入口，其他页面通过 tasks=1 打开它。
 */
import { HistoryOutlined } from '@ant-design/icons'
import { Button, Drawer } from 'antd'
import { useCallback, useEffect, useRef, useState } from 'react'
import { HelpTip } from '@/components/HelpTip'
import { PageHeader } from '@/components/PageHeader'
import { analysisScriptBrief } from '@/components/video-analysis/analysis-brief'
import { useVideoAnalysis } from '@/features/video-analysis/api/video-analysis.api'
import { useVideoGeneration } from '@/features/video-studio/api/video-studio.api'
import { GenerationBrief } from '@/features/video-studio/components/GenerationBrief'
import { GenerationForm } from '@/features/video-studio/components/GenerationForm'
import { GenerationPanel } from '@/features/video-studio/components/GenerationPanel'
import { VideoTaskList } from '@/features/video-studio/components/VideoTaskList'
import { VideoWorkflowHeader } from '@/features/video-studio/components/VideoWorkflowHeader'
import { useStudioParams } from '@/features/video-studio/hooks/useStudioParams'
import { scriptNextAction } from '@/features/video-studio/task-route'

export function VideoStudioPage(): React.JSX.Element {
  const params = useStudioParams()
  const { generationId, tasksRequested, clearTaskRequest, clearAnalysis } = params
  const { data: generation } = useVideoGeneration(generationId)
  const { data: analysis } = useVideoAnalysis(generationId ? undefined : params.fromAnalysisId)
  const seedText = (analysis ? analysisScriptBrief(analysis) : undefined) ?? params.seedBrief
  const [tasksOpen, setTasksOpen] = useState(tasksRequested)
  const heading = useRef<HTMLDivElement>(null)

  // 页面一直挂载在页签缓存中，其他页面再次带 tasks=1 进入时也要打开抽屉
  if (tasksRequested && !tasksOpen) setTasksOpen(true)

  useEffect(() => {
    if (tasksRequested) clearTaskRequest()
  }, [tasksRequested, clearTaskRequest])

  const onSeeded = useCallback(() => clearAnalysis(), [clearAnalysis])

  const showScript = (id?: string): void => {
    if (id) params.openGeneration(id)
    else params.closeGeneration()
    setTasksOpen(false)
    heading.current?.scrollIntoView({ block: 'start' })
  }

  return (
    <>
      <div ref={heading} className="video-studio-heading">
        <PageHeader
          title="脚本创作"
          description={
            <>
              写下要拍什么，生成脚本和分镜。{' '}
              <HelpTip title="文案和图片至少提供一项。本页只生成脚本，视频在「视频生成」页单独确认后才会提交。" />
            </>
          }
          extra={
            <Button icon={<HistoryOutlined />} onClick={() => setTasksOpen(true)}>
              全部任务
            </Button>
          }
        />
      </div>
      <VideoWorkflowHeader
        current="script"
        generation={generationId ? generation : undefined}
        next={generation && generationId ? scriptNextAction(generation) : undefined}
        onSwitchTask={() => setTasksOpen(true)}
      />
      <div className="video-brief-start">
        {generationId ? (
          <div className="video-script-detail" key={generationId}>
            <GenerationPanel generationId={generationId} />
            <GenerationBrief generationId={generationId} onNew={() => showScript()} />
          </div>
        ) : (
          <GenerationForm
            seedText={seedText}
            onSeeded={onSeeded}
            onCreated={created => showScript(created.id)}
          />
        )}
      </div>
      <Drawer title="全部任务" size={760} open={tasksOpen} onClose={() => setTasksOpen(false)}>
        <VideoTaskList
          selectedId={generationId}
          open={showScript}
          onNavigate={() => setTasksOpen(false)}
          onCreate={() => showScript()}
        />
      </Drawer>
    </>
  )
}
