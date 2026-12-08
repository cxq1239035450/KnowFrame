/**
 * @file 用户画像内容
 * @description 按画像状态展示内容：推断中显示进度提示、失败显示原因、完成后展示 Agent 推断的画像（醒目标注“Agent 推断”与置信度，含摘要、年龄性别地区语言、兴趣、痛点、内容偏好、偏好的开场钩子、节奏与形式偏好、沟通语气、依据内容与推断局限）；卡片与历史版本共用。
 */
import { RobotOutlined } from '@ant-design/icons'
import type { AudiencePersona, AudiencePersonaProfile } from '@knowframe/shared'
import { Alert, Descriptions, Empty, Flex, Spin, Tag, Tooltip, Typography } from 'antd'
import { formatDateTime } from '@/lib/format'
import { joinOrDash } from '../audience-persona'
import { ConfidenceTag } from './SocialTags'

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

function BulletList({ items }: { items: readonly string[] }): React.JSX.Element {
  if (items.length === 0) return <Typography.Text type="secondary">—</Typography.Text>
  return (
    <ul style={{ margin: 0, paddingInlineStart: 20 }}>
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  )
}

function ProfileView({ profile }: { profile: AudiencePersonaProfile }): React.JSX.Element {
  return (
    <Flex vertical gap={12}>
      <Flex gap={4} wrap>
        <Tooltip title="由 Agent 根据公开评论与互动推断，不是平台提供的受众统计数据">
          <Tag color="purple" icon={<RobotOutlined />}>
            Agent 推断
          </Tag>
        </Tooltip>
        <ConfidenceTag confidence={profile.confidence} />
      </Flex>
      <Typography.Paragraph style={{ margin: 0 }}>{profile.summary}</Typography.Paragraph>
      <Descriptions size="small" column={1}>
        <Descriptions.Item label="年龄段">{profile.ageRange}</Descriptions.Item>
        <Descriptions.Item label="性别倾向">{profile.genderSkew}</Descriptions.Item>
        <Descriptions.Item label="地区">{joinOrDash(profile.regions)}</Descriptions.Item>
        <Descriptions.Item label="语言">{joinOrDash(profile.languages)}</Descriptions.Item>
        <Descriptions.Item label="沟通语气">{profile.tone}</Descriptions.Item>
      </Descriptions>
      <Section title="兴趣">
        {profile.interests.length > 0 ? (
          <Flex gap={4} wrap>
            {profile.interests.map(interest => (
              <Tag key={interest}>{interest}</Tag>
            ))}
          </Flex>
        ) : (
          <Typography.Text type="secondary">—</Typography.Text>
        )}
      </Section>
      <Section title="痛点">
        <BulletList items={profile.painPoints} />
      </Section>
      <Section title="内容偏好">
        <BulletList items={profile.contentPreferences} />
      </Section>
      <Section title="偏好的开场钩子">
        <BulletList items={profile.hookPatterns} />
      </Section>
      <Section title="节奏与形式偏好">
        <BulletList items={profile.pacingPreferences} />
      </Section>
      <Section title="推断依据">
        <ul style={{ margin: 0, paddingInlineStart: 20 }}>
          {profile.evidence.map((item, index) => (
            <li key={index}>
              <Typography.Link href={item.url} target="_blank" rel="noreferrer">
                {item.note}
              </Typography.Link>
            </li>
          ))}
        </ul>
      </Section>
      {profile.caveats.length > 0 && (
        <Alert
          type="warning"
          title="推断局限"
          description={<BulletList items={profile.caveats} />}
        />
      )}
    </Flex>
  )
}

export function PersonaContent({ persona }: { persona: AudiencePersona }): React.JSX.Element {
  const footer = (
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
      依据 {persona.videoCount} 条爆款内容
      {persona.engine ? ` · ${persona.engine}` : ''} · 更新于 {formatDateTime(persona.updatedAt)}
    </Typography.Text>
  )

  if (persona.status === 'generating') {
    return (
      <Flex gap={8} align="center">
        <Spin size="small" />
        <Typography.Text type="secondary">
          Agent 正在根据 {persona.videoCount} 条爆款内容的评论与互动推断画像…
        </Typography.Text>
      </Flex>
    )
  }
  if (persona.status === 'failed') {
    return (
      <Flex vertical gap={8}>
        <Alert type="error" showIcon title={`画像生成失败：${persona.error ?? '未知错误'}`} />
        {footer}
      </Flex>
    )
  }
  if (!persona.profile) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有画像内容" />
  }
  return (
    <Flex vertical gap={8}>
      <ProfileView profile={persona.profile} />
      {footer}
    </Flex>
  )
}
