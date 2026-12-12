/**
 * @file 视频分析页
 * @description 主从布局：左栏分析记录，右栏选中记录的详情（视频、分析结果、bot 评分表与入库审批入口）；“新建分析”在抽屉中上传视频或填写链接，创建后关闭抽屉并打开新记录。选中的记录保存在 URL 参数 analysis 中，没有参数时默认打开最新一条；没有任何记录时整页引导新建。
 */
import { PlusOutlined } from '@ant-design/icons'
import { Button, Card, Drawer, Empty } from 'antd'
import { useEffect, useState } from 'react'
import { PageHeader } from '@/components/PageHeader'
import { useVideoAnalyses } from '@/features/video-analysis/api/video-analysis.api'
import { AnalysisCreateForms } from '@/features/video-analysis/components/AnalysisCreateForms'
import { AnalysisDetail } from '@/features/video-analysis/components/AnalysisDetail'
import {
  ANALYSIS_LIST_PAGE_SIZE,
  AnalysisList,
} from '@/features/video-analysis/components/AnalysisList'
import { useSelectedAnalysis } from '@/features/video-analysis/hooks/useSelectedAnalysis'

export function VideoAnalysisPage(): React.JSX.Element {
  const [analysisId, selectAnalysis] = useSelectedAnalysis()
  const [creating, setCreating] = useState(false)
  // 与左栏第一页是同一个查询，不会多发请求
  const firstPage = useVideoAnalyses({ page: 1, pageSize: ANALYSIS_LIST_PAGE_SIZE })
  const latestId = firstPage.data?.items[0]?.id
  const empty = firstPage.data?.total === 0 && !analysisId

  useEffect(() => {
    if (!analysisId && latestId) selectAnalysis(latestId, { replace: true })
  }, [analysisId, latestId, selectAnalysis])

  const openCreate = (): void => setCreating(true)

  return (
    <>
      <PageHeader
        title="视频分析"
        description="上传参考或竞品视频，Agent 拆解剧本、运镜与产品呈现，bot 校验后可提交入库审批。"
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            新建分析
          </Button>
        }
      />
      {empty ? (
        <Card size="small">
          <Empty description="还没有分析记录。上传一个参考视频或粘贴视频链接，分析结果会出现在这里。">
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              新建分析
            </Button>
          </Empty>
        </Card>
      ) : (
        <div className="analysis-workspace">
          <AnalysisList selectedId={analysisId} onOpen={selectAnalysis} onCreate={openCreate} />
          <AnalysisDetail key={analysisId ?? 'none'} analysisId={analysisId} />
        </div>
      )}
      <Drawer title="新建分析" size={560} open={creating} onClose={() => setCreating(false)}>
        <AnalysisCreateForms
          onCreated={analysis => {
            setCreating(false)
            selectAnalysis(analysis.id)
          }}
        />
      </Drawer>
    </>
  )
}
