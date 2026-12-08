/**
 * @file 视频分析页
 * @description 上传参考/竞品视频由 Agent 分析，bot 校验分析结果并给出评分表，结论进入入库审批；左侧上传、右侧详情、下方分析记录，选中的记录保存在 URL 参数 analysis 中。
 */
import { Col, Flex, Row, Typography } from 'antd'
import { useRef } from 'react'
import { AnalysisDetail } from '@/features/video-analysis/components/AnalysisDetail'
import { AnalysisList } from '@/features/video-analysis/components/AnalysisList'
import { AnalysisUploadCard } from '@/features/video-analysis/components/AnalysisUploadCard'
import { useSelectedAnalysis } from '@/features/video-analysis/hooks/useSelectedAnalysis'

export function VideoAnalysisPage(): React.JSX.Element {
  const [analysisId, selectAnalysis] = useSelectedAnalysis()
  const topRef = useRef<HTMLDivElement>(null)

  const openFromList = (id: string): void => {
    selectAnalysis(id)
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <Flex vertical gap={16}>
      <div ref={topRef} />
      <Flex vertical gap={8}>
        <Typography.Title level={3} style={{ margin: 0 }}>
          视频分析
        </Typography.Title>
        <Typography.Text type="secondary">
          上传参考或竞品视频 → Agent 拆解开头、结构、画面与节奏 → bot 校验评分 → 结论进入入库审批。
        </Typography.Text>
      </Flex>
      <Row gutter={[16, 16]} align="top">
        <Col xs={24} lg={9}>
          <AnalysisUploadCard onCreated={analysis => selectAnalysis(analysis.id)} />
        </Col>
        <Col xs={24} lg={15}>
          <AnalysisDetail key={analysisId ?? 'none'} analysisId={analysisId} />
        </Col>
      </Row>
      <AnalysisList selectedId={analysisId} onOpen={openFromList} />
    </Flex>
  )
}
