/**
 * @file 当前生成任务的素材
 * @description 脚本页显示创作输入、选用的角色（创建时的名称快照）、画面规格与脚本引擎。
 */
import { PlusOutlined } from '@ant-design/icons'
import {
  Button,
  Card,
  Collapse,
  Descriptions,
  Flex,
  Image,
  Result,
  Skeleton,
  Tag,
  Typography,
} from 'antd'
import { formatDateTime } from '@/lib/format'
import { ApiError, getErrorMessage } from '@/lib/request'
import { useIndustryTopics, useVideoGeneration, useVideoStudioMeta } from '../api/video-studio.api'
import { resolveEngineLabel } from '../generation-status'
import { ASPECT_RATIO_LABELS, formatPublishLabel } from '../publish-options'
import { formatTradeSummary } from '../trade-preset-form'

interface GenerationBriefProps {
  generationId: string
  onNew: () => void
}

export function GenerationBrief({ generationId, onNew }: GenerationBriefProps): React.JSX.Element {
  const { data: generation, isLoading, error } = useVideoGeneration(generationId)
  const { data: topics } = useIndustryTopics()
  const { data: meta } = useVideoStudioMeta()
  const newButton = (
    <Button size="small" icon={<PlusOutlined />} onClick={onNew}>
      新建生成任务
    </Button>
  )

  if (!generation) {
    const notFound = error instanceof ApiError && (error.status === 404 || error.status === 400)
    return (
      <Card title="当前任务" size="small" extra={newButton}>
        {isLoading ? (
          <Skeleton active paragraph={{ rows: 5 }} />
        ) : (
          <Result
            status={notFound ? '404' : 'error'}
            title={notFound ? '生成记录不存在' : getErrorMessage(error)}
          />
        )}
      </Card>
    )
  }

  const title = generation.title?.trim() || '未命名任务'
  const topicName = generation.topicId
    ? (topics?.items.find(topic => topic.id === generation.topicId)?.name ?? '已删除的行业')
    : '通用'

  return (
    <Card
      size="small"
      extra={newButton}
      title={
        <Flex gap={8} align="center" style={{ minWidth: 0 }}>
          <Tag color="blue" style={{ marginInlineEnd: 0 }}>
            当前任务
          </Tag>
          <Typography.Text strong ellipsis={{ tooltip: title }}>
            {title}
          </Typography.Text>
        </Flex>
      }
    >
      <Descriptions size="small" column={1} styles={{ label: { width: 76 } }}>
        <Descriptions.Item label="文案">
          {generation.inputText ? (
            <Typography.Paragraph
              className="pre-wrap"
              ellipsis={{ rows: 6, expandable: 'collapsible' }}
              style={{ margin: 0 }}
            >
              {generation.inputText}
            </Typography.Paragraph>
          ) : (
            <Typography.Text type="secondary">未填写</Typography.Text>
          )}
        </Descriptions.Item>
        <Descriptions.Item label="参考图片">
          {generation.imageUrl ? (
            <Image src={generation.imageUrl} alt="参考图片" width={96} />
          ) : (
            <Typography.Text type="secondary">未上传</Typography.Text>
          )}
        </Descriptions.Item>
        <Descriptions.Item label="发布平台">
          {formatPublishLabel(generation, true)}
        </Descriptions.Item>
        <Descriptions.Item label="行业">{topicName}</Descriptions.Item>
        {generation.characters?.length ? (
          <Descriptions.Item label="出镜角色">
            {generation.characters.map(character => (
              <Tag key={character.id} bordered={false}>
                {character.name}
              </Tag>
            ))}
          </Descriptions.Item>
        ) : null}
        {generation.trade && (
          <Descriptions.Item label="外贸预设">
            {formatTradeSummary(generation.trade)}
          </Descriptions.Item>
        )}
        {generation.trade?.coreMessage && (
          <Descriptions.Item label="核心信息">{generation.trade.coreMessage}</Descriptions.Item>
        )}
        <Descriptions.Item label="风格">
          {generation.contentStyle || generation.visualStyle ? (
            `内容：${generation.contentStyle || '不限'}／画面：${generation.visualStyle || '不限'}`
          ) : (
            <Typography.Text type="secondary">不限</Typography.Text>
          )}
        </Descriptions.Item>
        <Descriptions.Item label="规格">
          {generation.durationSec} 秒 · {ASPECT_RATIO_LABELS[generation.aspectRatio]}
        </Descriptions.Item>

        <Descriptions.Item label="创建于">{formatDateTime(generation.createdAt)}</Descriptions.Item>
      </Descriptions>
      <Collapse
        ghost
        size="small"
        items={[
          {
            key: 'details',
            label: '详细信息',
            children: (
              <Descriptions size="small" column={1}>
                <Descriptions.Item label="脚本引擎">
                  {resolveEngineLabel(generation.scriptEngine, meta?.scriptEngine) ?? '—'}
                </Descriptions.Item>
              </Descriptions>
            ),
          },
        ]}
      />
    </Card>
  )
}
