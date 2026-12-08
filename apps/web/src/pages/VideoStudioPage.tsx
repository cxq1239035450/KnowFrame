/**
 * @file 视频生成与评分页
 * @description 组合视频工作室的五个标签页：生成（素材 → 脚本 → 视频）、打分、汇总、视频列表、发布与数据（成片发布到社媒投放位置后的记录与数据）；当前标签页与选中对象保存在 URL 参数中。
 */
import { Flex, Tabs, Typography } from 'antd'
import { useStudioTabRefresh } from '@/features/video-studio/api/video-studio.api'
import { GenerateTab } from '@/features/video-studio/components/GenerateTab'
import { PublicationTab } from '@/features/video-studio/components/PublicationTab'
import { RateTab } from '@/features/video-studio/components/RateTab'
import { RenderListTab } from '@/features/video-studio/components/RenderListTab'
import { SummaryTab } from '@/features/video-studio/components/SummaryTab'
import { parseStudioTab, useStudioParams } from '@/features/video-studio/hooks/useStudioParams'

export function VideoStudioPage(): React.JSX.Element {
  const params = useStudioParams()
  const refreshTab = useStudioTabRefresh()

  const items = [
    {
      key: 'generate',
      label: '生成',
      children: (
        <GenerateTab
          generationId={params.generationId}
          onOpenGeneration={params.openGeneration}
          onRate={params.rateRender}
          onViewPublications={params.showPublications}
        />
      ),
    },
    {
      key: 'rate',
      label: '打分',
      children: <RateTab renderId={params.renderId} onSelectRender={params.selectRender} />,
    },
    {
      key: 'summary',
      label: '汇总',
      children: (
        <SummaryTab renderId={params.summaryRenderId} onRenderChange={params.setSummaryRender} />
      ),
    },
    {
      key: 'videos',
      label: '视频列表',
      children: (
        <RenderListTab
          onRate={params.rateRender}
          onSummary={params.showSummary}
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
        />
      ),
    },
  ]

  return (
    <Flex vertical gap={8}>
      <Typography.Title level={3} style={{ margin: 0 }}>
        视频生成与评分
      </Typography.Title>
      <Typography.Text type="secondary">
        生成：文案/图片 → 参考知识库写脚本与提示词（bot 校验评分）→ 渲染视频。打分：5
        项分别打分，不计算总分；汇总按视频和评分时间统计。发布：选择投放位置发布成片，在“发布与数据”查看播放与互动。
      </Typography.Text>
      <Tabs
        activeKey={params.tab}
        items={items}
        onChange={key => {
          const tab = parseStudioTab(key)
          refreshTab(tab)
          params.setTab(tab)
        }}
      />
    </Flex>
  )
}
