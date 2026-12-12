/**
 * @file 视频分析的运镜维度
 * @description 展示分析结果的运镜维度：整体镜头语言、拍摄方式与运镜手法表（名称、出现位置与作用）；逐镜头的景别与运镜在分镜中。早期的分析结果没有运镜维度，提示重新分析补充。
 */
import type { VideoAnalysisCameraTechnique, VideoAnalysisCameraWork } from '@knowframe/shared'
import { Flex, Table, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { Paragraph, Section } from './AnalysisSection'

const TECHNIQUE_COLUMNS: ColumnsType<VideoAnalysisCameraTechnique> = [
  { title: '手法', dataIndex: 'name', width: 120 },
  { title: '出现位置与作用', dataIndex: 'usage' },
]

export function CameraWorkView({
  cameraWork,
}: {
  cameraWork: VideoAnalysisCameraWork | null
}): React.JSX.Element {
  if (!cameraWork) {
    return (
      <Typography.Text type="secondary">
        这条记录分析时还没有运镜维度，重新分析后补充；逐镜头的运镜见“分镜”。
      </Typography.Text>
    )
  }
  return (
    <Flex vertical gap={12}>
      <Section title="镜头语言">
        <Paragraph>{cameraWork.summary}</Paragraph>
      </Section>
      <Section title="拍摄方式">
        <Paragraph>{cameraWork.shooting}</Paragraph>
      </Section>
      <Section title={`运镜手法（${cameraWork.techniques.length}）`}>
        {cameraWork.techniques.length > 0 ? (
          <Table
            rowKey="name"
            size="small"
            columns={TECHNIQUE_COLUMNS}
            dataSource={cameraWork.techniques}
            pagination={false}
          />
        ) : (
          <Typography.Text type="secondary">以固定机位为主，没有明显的运镜手法</Typography.Text>
        )}
      </Section>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        逐镜头的景别、运镜与转场见“分镜”。
      </Typography.Text>
    </Flex>
  )
}
