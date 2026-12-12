/**
 * @file 视频分析的补充维度
 * @description 展示分析时选择的补充维度（视听包装、节奏剪辑、人物出镜、爆款因素）：突出的维度排在前面并用醒目颜色标出突出程度，每个维度给出概述与要点；另提供结果顶部的“亮点”标签，只列出突出的维度。
 */
import {
  ASPECT_PROMINENCE_LABELS,
  AspectProminence,
  VIDEO_ANALYSIS_ASPECT_DESCRIPTIONS,
  VIDEO_ANALYSIS_ASPECT_LABELS,
  type VideoAnalysisAspectInsight,
} from '@knowframe/shared'
import { Card, Flex, Tag, Tooltip, Typography } from 'antd'
import { PROMINENCE_COLORS, sortAspectInsights } from './analysis-status'
import { BulletList, Paragraph } from './AnalysisSection'

function ProminenceTag({
  prominence,
}: {
  prominence: VideoAnalysisAspectInsight['prominence']
}): React.JSX.Element {
  return (
    <Tag color={PROMINENCE_COLORS[prominence]} style={{ marginInlineEnd: 0 }}>
      {ASPECT_PROMINENCE_LABELS[prominence]}
    </Tag>
  )
}

export function AspectInsightsView({
  insights,
}: {
  insights: readonly VideoAnalysisAspectInsight[]
}): React.JSX.Element {
  return (
    <Flex vertical gap={12}>
      {sortAspectInsights(insights).map(insight => (
        <Card
          key={insight.aspect}
          size="small"
          title={
            <Flex gap={8} align="center">
              <Tooltip title={VIDEO_ANALYSIS_ASPECT_DESCRIPTIONS[insight.aspect]}>
                {VIDEO_ANALYSIS_ASPECT_LABELS[insight.aspect]}
              </Tooltip>
              <ProminenceTag prominence={insight.prominence} />
            </Flex>
          }
        >
          <Flex vertical gap={8}>
            <Paragraph>{insight.summary}</Paragraph>
            <BulletList items={insight.points} empty="没有更多要点" />
          </Flex>
        </Card>
      ))}
    </Flex>
  )
}

/** 只列出突出的补充维度；没有时不渲染 */
export function AspectHighlights({
  insights,
}: {
  insights: readonly VideoAnalysisAspectInsight[]
}): React.JSX.Element | null {
  const highlights = insights.filter(insight => insight.prominence === AspectProminence.HIGH)
  if (highlights.length === 0) return null
  return (
    <Flex gap={8} align="center" wrap>
      <Typography.Text strong>亮点</Typography.Text>
      {sortAspectInsights(highlights).map(insight => (
        <Tooltip key={insight.aspect} title={insight.summary}>
          <Tag color={PROMINENCE_COLORS[AspectProminence.HIGH]} style={{ marginInlineEnd: 0 }}>
            {VIDEO_ANALYSIS_ASPECT_LABELS[insight.aspect]}突出
          </Tag>
        </Tooltip>
      ))}
    </Flex>
  )
}
