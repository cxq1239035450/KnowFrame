/**
 * @file 成片交付物面板
 * @description 展示一轮制作的结果：质检评分与问题、脚本、分镜、素材与成片存储 key、引用资料。
 */
import { QcIssueType, type QcIssue, type StoryboardScene, type VideoDeliverable } from '@knowframe/shared'
import { Card, Descriptions, Flex, Progress, Table, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'

const QC_ISSUE_LABELS: Record<QcIssueType, string> = {
  [QcIssueType.VISUAL]: '画面',
  [QcIssueType.AUDIO]: '音频',
  [QcIssueType.SUBTITLE]: '字幕',
  [QcIssueType.CONTENT]: '内容',
  [QcIssueType.TIMING]: '节奏',
}

const SCENE_COLUMNS: ColumnsType<StoryboardScene> = [
  { title: '#', dataIndex: 'index', width: 56, render: (index: number) => index + 1 },
  { title: '画面', dataIndex: 'description' },
  { title: '旁白', dataIndex: 'narration' },
  { title: '时长', dataIndex: 'durationSec', width: 80, render: (sec: number) => `${sec}s` },
]

const ISSUE_COLUMNS: ColumnsType<QcIssue> = [
  { title: '类型', dataIndex: 'type', width: 90, render: (type: QcIssueType) => <Tag>{QC_ISSUE_LABELS[type]}</Tag> },
  { title: '时间码', dataIndex: 'timecode', width: 110 },
  { title: '描述', dataIndex: 'description' },
]

export function VideoDeliverablePanel({ deliverable }: { deliverable: VideoDeliverable }): React.JSX.Element {
  const { qc } = deliverable
  return (
    <Flex vertical gap={16}>
      <Card title="质检结果" size="small">
        <Flex gap={24} align="center">
          <Progress type="circle" percent={qc.score} size={88} status={qc.passed ? 'success' : 'exception'} />
          <Flex vertical gap={8} flex={1}>
            <span>{qc.passed ? <Tag color="success">质检通过</Tag> : <Tag color="error">质检未通过</Tag>}</span>
            <Table
              rowKey={issue => `${issue.type}-${issue.timecode}-${issue.description}`}
              size="small"
              columns={ISSUE_COLUMNS}
              dataSource={qc.issues}
              pagination={false}
              locale={{ emptyText: '未发现问题' }}
            />
          </Flex>
        </Flex>
      </Card>
      <Card title="脚本" size="small">
        <Typography.Paragraph className="pre-wrap">{deliverable.script}</Typography.Paragraph>
      </Card>
      <Card title="分镜" size="small">
        <Table rowKey="index" size="small" columns={SCENE_COLUMNS} dataSource={deliverable.storyboard} pagination={false} />
      </Card>
      <Card title="素材与成片" size="small">
        <Descriptions column={1} size="small">
          <Descriptions.Item label="成片">{deliverable.videoKey}</Descriptions.Item>
          <Descriptions.Item label="配音">{deliverable.voiceoverKey}</Descriptions.Item>
          <Descriptions.Item label="镜头">{deliverable.shotKeys.join('，') || '-'}</Descriptions.Item>
        </Descriptions>
      </Card>
      <Card title="引用资料" size="small">
        {deliverable.citations.length === 0 && <Typography.Text type="secondary">本轮未引用知识库资料</Typography.Text>}
        <Flex vertical gap={4}>
          {deliverable.citations.map(citation => (
            <span key={`${citation.entryId}-${citation.version}`}>
              {citation.sourceUrl ? (
                <Typography.Link href={citation.sourceUrl} target="_blank" rel="noreferrer">
                  {citation.title}
                </Typography.Link>
              ) : (
                citation.title
              )}
              <Typography.Text type="secondary">（v{citation.version}）</Typography.Text>
            </span>
          ))}
        </Flex>
      </Card>
    </Flex>
  )
}
