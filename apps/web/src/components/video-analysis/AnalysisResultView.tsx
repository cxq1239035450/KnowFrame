/**
 * @file 视频分析结果
 * @description 展示 Agent 的分析结果：总结、突出的补充维度（亮点）与内容标签在上方，剧本、运镜、产品三个主维度、逐镜头分镜与补充维度（有时才显示）用标签页切换，下方是可借鉴做法与风险。视频分析页与爆款内容详情共用；标签只在这里展示，列表不展示也不筛选。
 */
import type { VideoAnalysisResult } from '@knowframe/shared'
import { Flex, Tabs } from 'antd'
import { AspectHighlights, AspectInsightsView } from './AnalysisAspectViews'
import { CameraWorkView } from './AnalysisCameraWorkView'
import { ProductView, ScriptView, StoryboardView } from './AnalysisDimensionViews'
import { BulletList, Paragraph, Section, TagList } from './AnalysisSection'

export function AnalysisResultView({ result }: { result: VideoAnalysisResult }): React.JSX.Element {
  const tabs = [
    { key: 'script', label: '剧本', children: <ScriptView script={result.script} /> },
    {
      key: 'camera',
      label: '运镜',
      children: <CameraWorkView cameraWork={result.cameraWork} />,
    },
    { key: 'product', label: '产品', children: <ProductView product={result.product} /> },
    {
      key: 'storyboard',
      label: `分镜（${result.storyboard.shots.length}）`,
      children: <StoryboardView storyboard={result.storyboard} />,
    },
  ]
  if (result.aspects.length > 0) {
    tabs.push({
      key: 'aspects',
      label: `补充维度（${result.aspects.length}）`,
      children: <AspectInsightsView insights={result.aspects} />,
    })
  }

  return (
    <Flex vertical gap={16}>
      <Section title="总结">
        <Paragraph>{result.summary}</Paragraph>
      </Section>
      <AspectHighlights insights={result.aspects} />
      <Section title={`内容标签（${result.tags.length}）`}>
        <TagList items={result.tags} color="blue" />
      </Section>
      <Tabs size="small" items={tabs} />
      <Section title="可借鉴">
        <BulletList items={result.takeaways} empty="无" />
      </Section>
      <Section title="风险与不建议照搬">
        <BulletList items={result.risks} empty="未发现明显风险" />
      </Section>
    </Flex>
  )
}
