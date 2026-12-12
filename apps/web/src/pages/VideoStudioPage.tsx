/**
 * @file 视频工作室页
 * @description 工作室提供素材与脚本、成片列表、发布与数据。仅素材与脚本页展示当前任务的跨页流程。
 */
import { Tabs } from 'antd'
import { useNavigate } from 'react-router'
import { VideoWorkflowNav } from '@/features/video-studio/components/VideoWorkflowNav'
import { videoWorkflowUrl } from '@/features/video-studio/video-workflow'
import { PageHeader } from '@/components/PageHeader'
import { useStudioTabRefresh } from '@/features/video-studio/api/video-studio.api'
import { GenerateTab } from '@/features/video-studio/components/GenerateTab'
import { PublicationTab } from '@/features/video-studio/components/PublicationTab'
import { RenderListTab } from '@/features/video-studio/components/RenderListTab'
import {
  parseStudioTab,
  type StudioTab,
  useStudioParams,
} from '@/features/video-studio/hooks/useStudioParams'

export function VideoStudioPage(): React.JSX.Element {
  const params = useStudioParams()
  const refreshTab = useStudioTabRefresh()
  const navigate = useNavigate()

  const switchTab = (tab: StudioTab): void => {
    refreshTab(tab)
    params.setTab(tab)
  }

  const items = [
    {
      key: 'generate',
      label: '素材与脚本',
      children: (
        <GenerateTab
          generationId={params.generationId}
          onOpenGeneration={params.openGeneration}
          onNewGeneration={params.closeGeneration}
          onViewPublications={params.showPublications}
          onProduce={id => void navigate(videoWorkflowUrl('clips', id))}
        />
      ),
    },
    {
      key: 'videos',
      label: '成片列表',
      children: <RenderListTab onViewPublications={params.showPublications} />,
    },
    {
      key: 'publish',
      label: '发布与数据',
      children: (
        <PublicationTab
          active={params.tab === 'publish'}
          renderId={params.publishRenderId}
          onClearRender={() => params.showPublications(undefined)}
        />
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title="视频工作室"
        description={
          params.tab === 'generate'
            ? '提交文案或图片生成脚本，按 Bot 建议修改后进入镜头制作。'
            : '预览和发布成片，跟踪各平台的播放与互动。'
        }
        extra={
          params.tab === 'generate' ? (
            <VideoWorkflowNav current="script" generationId={params.generationId} />
          ) : undefined
        }
      />
      <Tabs activeKey={params.tab} items={items} onChange={key => switchTab(parseStudioTab(key))} />
    </>
  )
}
