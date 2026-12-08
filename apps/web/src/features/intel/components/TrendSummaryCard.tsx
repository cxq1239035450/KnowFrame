/**
 * @file 爆款规律总结卡片
 * @description 展示爆款内容批次的爆款规律总结（醒目标注“Agent 总结”与置信度）：概述、选题方向、开场钩子规律、高频内容标签（含出现次数）、文案建议、Hashtag 建议、发布时间规律、各版位差异、依据内容与局限；有入库候选时提供入库审批入口。
 */
import { AuditOutlined, RobotOutlined } from '@ant-design/icons'
import type { SocialTrendSummary } from '@knowframe/shared'
import { Alert, Card, Flex, Tag, Typography } from 'antd'
import { Link } from 'react-router'
import { buildApprovalLink } from '../audience-persona'
import { getPlacementMeta } from '../social-labels'
import { ConfidenceTag, ValueTags } from './SocialTags'

function Section({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <Flex vertical gap={4}>
      <Typography.Text strong>{title}</Typography.Text>
      {children}
    </Flex>
  )
}

function BulletList({ items }: { items: readonly React.ReactNode[] }): React.JSX.Element {
  if (items.length === 0) return <Typography.Text type="secondary">—</Typography.Text>
  return (
    <ul style={{ margin: 0, paddingInlineStart: 20 }}>
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  )
}

interface TrendSummaryCardProps {
  summary: SocialTrendSummary
  candidateId: string | null
}

export function TrendSummaryCard({
  summary,
  candidateId,
}: TrendSummaryCardProps): React.JSX.Element {
  return (
    <Card
      size="small"
      title={
        <Flex gap={8} align="center" wrap>
          爆款规律总结
          <Tag color="purple" icon={<RobotOutlined />}>
            Agent 总结
          </Tag>
          <ConfidenceTag confidence={summary.confidence} />
        </Flex>
      }
      extra={
        candidateId && (
          <Link to={buildApprovalLink(candidateId)}>
            <AuditOutlined /> 入库审批
          </Link>
        )
      }
    >
      <Flex vertical gap={12}>
        <Typography.Paragraph style={{ margin: 0 }}>{summary.summary}</Typography.Paragraph>
        <Section title="选题方向">
          <BulletList items={summary.topicDirections} />
        </Section>
        <Section title="开场钩子规律">
          <BulletList items={summary.hookPatterns} />
        </Section>
        <Section title="高频内容标签">
          {summary.topContentTags.length > 0 ? (
            <Flex gap={4} wrap>
              {summary.topContentTags.map(item => (
                <Tag key={item.tag}>
                  {item.tag} × {item.count}
                </Tag>
              ))}
            </Flex>
          ) : (
            <Typography.Text type="secondary">—</Typography.Text>
          )}
        </Section>
        <Section title="文案建议">
          <BulletList items={summary.copywritingTips} />
        </Section>
        <Section title="Hashtag 建议">
          <ValueTags values={summary.hashtagSuggestions} color="blue" />
        </Section>
        <Section title="发布时间规律">
          <BulletList items={summary.postingTimeObservations} />
        </Section>
        <Section title="各版位差异">
          <BulletList
            items={summary.placementNotes.map(item => (
              <>
                <Typography.Text strong>{getPlacementMeta(item.placement).label}</Typography.Text>：
                {item.note}
              </>
            ))}
          />
        </Section>
        <Section title="总结依据">
          <BulletList
            items={summary.evidence.map(item => (
              <Typography.Link href={item.url} target="_blank" rel="noreferrer">
                {item.note}
              </Typography.Link>
            ))}
          />
        </Section>
        {summary.caveats.length > 0 && (
          <Alert
            type="warning"
            title="总结局限"
            description={<BulletList items={summary.caveats} />}
          />
        )}
      </Flex>
    </Card>
  )
}
