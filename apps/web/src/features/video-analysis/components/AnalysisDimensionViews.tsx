/**
 * @file 视频分析的三个维度
 * @description 分别展示分析结果的产品维度（名称、品类、卖点、呈现方式、场景与人群）、剧本维度（主题、开头钩子与手法、叙事结构时间码表、口播文案与行动引导）和分镜维度（逐镜头表格：时间、景别、运镜、画面、字幕/口播、转场，以及画面风格、声音与节奏）。
 */
import type {
  VideoAnalysisProduct,
  VideoAnalysisScript,
  VideoAnalysisSegment,
  VideoAnalysisShot,
  VideoAnalysisStoryboard,
} from '@knowframe/shared'
import { Descriptions, Flex, Table, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { formatSegmentRange } from '../analysis-status'
import { BulletList, Paragraph, Section, TagList } from './AnalysisSection'

const UNKNOWN = '无法从关键帧判断'

const optional = (value: string | null): React.ReactNode =>
  value ?? <Typography.Text type="secondary">—</Typography.Text>

const SEGMENT_COLUMNS: ColumnsType<VideoAnalysisSegment> = [
  { title: '时间', key: 'range', width: 130, render: (_, item) => formatSegmentRange(item) },
  { title: '作用', dataIndex: 'purpose', width: 120 },
  { title: '内容', dataIndex: 'description' },
]

const SHOT_COLUMNS: ColumnsType<VideoAnalysisShot> = [
  { title: '时间', key: 'range', width: 130, render: (_, item) => formatSegmentRange(item) },
  { title: '景别', dataIndex: 'shotSize', width: 72 },
  { title: '运镜', dataIndex: 'camera', width: 88 },
  { title: '画面', dataIndex: 'visual', width: 220 },
  { title: '字幕/口播', dataIndex: 'caption', width: 180, render: optional },
  { title: '转场', dataIndex: 'transition', width: 80, render: optional },
]

export function ProductView({ product }: { product: VideoAnalysisProduct }): React.JSX.Element {
  return (
    <Flex vertical gap={12}>
      {product.present ? (
        <Descriptions size="small" column={1} bordered>
          <Descriptions.Item label="产品">{product.name ?? UNKNOWN}</Descriptions.Item>
          <Descriptions.Item label="品类">{product.category ?? UNKNOWN}</Descriptions.Item>
        </Descriptions>
      ) : (
        <Typography.Text type="secondary">视频中没有出现明确的产品</Typography.Text>
      )}
      {product.present && (
        <Section title="卖点">
          <BulletList items={product.sellingPoints} empty="未提炼出卖点" />
        </Section>
      )}
      <Section title="呈现方式">
        <Paragraph>{product.presentation}</Paragraph>
      </Section>
      <Descriptions size="small" column={1} bordered>
        <Descriptions.Item label="使用场景">{product.scenarios}</Descriptions.Item>
        <Descriptions.Item label="目标人群">{product.audience}</Descriptions.Item>
      </Descriptions>
    </Flex>
  )
}

export function ScriptView({ script }: { script: VideoAnalysisScript }): React.JSX.Element {
  return (
    <Flex vertical gap={12}>
      <Section title="主题">
        <Paragraph>{script.theme}</Paragraph>
      </Section>
      <Section title="开头钩子">
        <Paragraph>{script.hook.description}</Paragraph>
        {script.hook.techniques.length > 0 && (
          <TagList items={script.hook.techniques} color="geekblue" />
        )}
      </Section>
      <Section title="叙事结构">
        <Table
          rowKey={item => `${item.startSec}-${item.endSec}-${item.purpose}`}
          size="small"
          columns={SEGMENT_COLUMNS}
          dataSource={script.structure}
          pagination={false}
        />
      </Section>
      <Section title="口播与文案">
        <Paragraph>{script.copywriting}</Paragraph>
      </Section>
      <Section title="行动引导">
        {script.callToAction ? (
          <Paragraph>{script.callToAction}</Paragraph>
        ) : (
          <Typography.Text type="secondary">没有明确的行动引导</Typography.Text>
        )}
      </Section>
    </Flex>
  )
}

export function StoryboardView({
  storyboard,
}: {
  storyboard: VideoAnalysisStoryboard
}): React.JSX.Element {
  return (
    <Flex vertical gap={12}>
      <Typography.Text type="secondary">
        共 {storyboard.shots.length} 个镜头，根据关键帧推断。
      </Typography.Text>
      <Table
        rowKey={item => `${item.startSec}-${item.endSec}`}
        size="small"
        columns={SHOT_COLUMNS}
        dataSource={storyboard.shots}
        pagination={false}
        scroll={{ x: 770 }}
      />
      <Descriptions size="small" column={1} bordered>
        <Descriptions.Item label="画面风格">{storyboard.style}</Descriptions.Item>
        <Descriptions.Item label="声音（推断）">{storyboard.audio}</Descriptions.Item>
        <Descriptions.Item label="节奏">{storyboard.pacing}</Descriptions.Item>
      </Descriptions>
    </Flex>
  )
}
