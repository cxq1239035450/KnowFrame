/**
 * @file 成片与发布页
 * @description 视频创作第四步：「成片列表」预览、上传与发布成片（行内主操作为发布，使用已有的发布弹窗），「发布与数据」跟踪发布记录与平台数据。地址带 generation 时页头显示该任务的流程进度并高亮它的成片；标签页切换时刷新该页数据。
 */
import { Tabs } from 'antd'
import { PageHeader } from '@/components/PageHeader'
import {
  usePublishingTabRefresh,
  useVideoGeneration,
} from '@/features/video-studio/api/video-studio.api'
import { PublicationTab } from '@/features/video-studio/components/PublicationTab'
import { RenderListTab } from '@/features/video-studio/components/RenderListTab'
import { VideoWorkflowHeader } from '@/features/video-studio/components/VideoWorkflowHeader'
import {
  parsePublishingTab,
  type PublishingTab,
  usePublishingParams,
} from '@/features/video-studio/hooks/usePublishingParams'

export function VideoPublishingPage(): React.JSX.Element {
  const params = usePublishingParams()
  const refreshTab = usePublishingTabRefresh()
  const { data: generation } = useVideoGeneration(params.generationId)

  const switchTab = (tab: PublishingTab): void => {
    refreshTab(tab)
    params.setTab(tab)
  }

  return (
    <>
      <PageHeader title="成片与发布" description="预览成片、发布到社媒平台，并跟踪播放与互动。" />
      {params.generationId && <VideoWorkflowHeader current="publish" generation={generation} />}
      <Tabs
        activeKey={params.tab}
        onChange={key => switchTab(parsePublishingTab(key))}
        items={[
          {
            key: 'videos',
            label: '成片列表',
            children: (
              <RenderListTab
                generationId={params.generationId}
                onViewPublications={params.showPublications}
              />
            ),
          },
          {
            key: 'publish',
            label: '发布与数据',
            children: (
              <PublicationTab
                active={params.tab === 'publish'}
                renderId={params.publishRenderId}
                onClearRender={() => params.showPublications(undefined)}
                onGoVideos={() => switchTab('videos')}
              />
            ),
          },
        ]}
      />
    </>
  )
}
