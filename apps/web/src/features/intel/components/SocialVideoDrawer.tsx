/**
 * @file 爆款内容详情抽屉
 * @description 两个标签页：内容详情与视频拆解。内容详情展示一条爆款内容的版位、行业采集配置、市场与语言、发布账号、数据依据、发布时间（含相对时间）与时长、采集时间、播放与互动数据（拿不到的显示“—”）、开场钩子、全部内容标签与原帖 Hashtag、描述、Agent 对爆款原因的判断与评论样本，并提供原内容链接；视频拆解展示剧本、运镜、产品与补充维度的分析结果，没有时可手动发起。
 */
import { LinkOutlined, RobotOutlined } from '@ant-design/icons'
import type { SocialVideo } from '@knowframe/shared'
import {
  Button,
  Card,
  Col,
  Descriptions,
  Drawer,
  Empty,
  Flex,
  Result,
  Row,
  Spin,
  Statistic,
  Tabs,
  Tag,
  Typography,
} from 'antd'
import { formatCompactNumber, formatDateTime } from '@/lib/format'
import { ApiError, getErrorMessage } from '@/lib/request'
import { useSocialVideo } from '../api/intel-social.api'
import { formatTopicName } from '../social-labels'
import { formatDuration, formatRelativeTime, METRIC_FIELDS } from '../social-video'
import { MarketLanguageTags, PlacementTag, ValueTags, VideoSourceTag } from './SocialTags'
import { SocialVideoBreakdown } from './SocialVideoBreakdown'

function TextCard({ title, text }: { title: React.ReactNode; text: string }): React.JSX.Element {
  return (
    <Card size="small" title={title}>
      <Typography.Paragraph className="pre-wrap" style={{ margin: 0 }}>
        {text || '—'}
      </Typography.Paragraph>
    </Card>
  )
}

function VideoDetail({ video }: { video: SocialVideo }): React.JSX.Element {
  return (
    <Flex vertical gap={16}>
      <Descriptions size="small" column={2}>
        <Descriptions.Item label="版位">
          <PlacementTag placement={video.placement} />
        </Descriptions.Item>
        <Descriptions.Item label="行业配置">{formatTopicName(video.topicName)}</Descriptions.Item>
        <Descriptions.Item label="市场 / 语言" span={2}>
          <MarketLanguageTags market={video.market} language={video.language} />
        </Descriptions.Item>
        <Descriptions.Item label="发布账号">
          {video.accountUrl ? (
            <Typography.Link href={video.accountUrl} target="_blank" rel="noreferrer">
              {video.accountName}
            </Typography.Link>
          ) : (
            video.accountName
          )}
        </Descriptions.Item>
        <Descriptions.Item label="数据依据">
          <VideoSourceTag source={video.dataSource} />
        </Descriptions.Item>
        <Descriptions.Item label="发布时间">
          {video.publishedAt
            ? `${formatDateTime(video.publishedAt)}（${formatRelativeTime(video.publishedAt)}）`
            : '未知'}
        </Descriptions.Item>
        <Descriptions.Item label="时长">{formatDuration(video.durationSec)}</Descriptions.Item>
        <Descriptions.Item label="首次采集">{formatDateTime(video.firstSeenAt)}</Descriptions.Item>
        <Descriptions.Item label="最近采集">{formatDateTime(video.lastSeenAt)}</Descriptions.Item>
      </Descriptions>
      <Card size="small" title="播放与互动" extra="拿不到的数据显示为“—”">
        <Row gutter={16}>
          {METRIC_FIELDS.map(field => (
            <Col span={6} key={field.key}>
              <Statistic
                title={field.label}
                value={formatCompactNumber(video.metrics[field.key])}
              />
            </Col>
          ))}
        </Row>
      </Card>
      <TextCard title="开场钩子" text={video.hookSummary} />
      <Card size="small" title={`内容标签（${video.contentTags.length}）`}>
        <ValueTags values={video.contentTags} />
      </Card>
      <Card size="small" title="原帖 Hashtag">
        <ValueTags values={video.hashtags} color="blue" />
      </Card>
      <TextCard title="描述" text={video.description} />
      <TextCard
        title={
          <Flex gap={8} align="center">
            为什么爆
            <Tag color="purple" icon={<RobotOutlined />}>
              Agent 判断
            </Tag>
          </Flex>
        }
        text={video.popularityReason}
      />
      <Card size="small" title={`评论样本（${video.sampleComments.length}）`}>
        {video.sampleComments.length > 0 ? (
          <ul style={{ margin: 0, paddingInlineStart: 20 }}>
            {video.sampleComments.map((comment, index) => (
              <li key={index}>{comment}</li>
            ))}
          </ul>
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有采集到评论" />
        )}
      </Card>
      <Flex>
        <Button href={video.url} target="_blank" rel="noreferrer" icon={<LinkOutlined />}>
          打开原内容
        </Button>
      </Flex>
    </Flex>
  )
}

interface SocialVideoDrawerProps {
  videoId: string | undefined
  onClose: () => void
}

export function SocialVideoDrawer({ videoId, onClose }: SocialVideoDrawerProps): React.JSX.Element {
  const { data: video, isLoading, error } = useSocialVideo(videoId)

  const body = (): React.ReactNode => {
    if (isLoading) return <Spin />
    if (!video) {
      const notFound = error instanceof ApiError && (error.status === 404 || error.status === 400)
      return (
        <Result
          status={notFound ? '404' : 'error'}
          title={notFound ? '内容不存在' : getErrorMessage(error)}
        />
      )
    }
    return (
      <Flex vertical>
        <Typography.Title level={5} style={{ margin: 0 }}>
          {video.title || '（无标题）'}
        </Typography.Title>
        <Tabs
          items={[
            { key: 'detail', label: '内容详情', children: <VideoDetail video={video} /> },
            {
              key: 'breakdown',
              label: '视频拆解',
              children: <SocialVideoBreakdown video={video} />,
            },
          ]}
        />
      </Flex>
    )
  }

  return (
    <Drawer open={Boolean(videoId)} onClose={onClose} size={720} title="爆款内容" destroyOnHidden>
      {body()}
    </Drawer>
  )
}
