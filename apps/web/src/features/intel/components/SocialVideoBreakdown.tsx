/**
 * @file 爆款内容的视频拆解
 * @description 爆款内容详情中的拆解区：展示这条内容的视频分析任务（状态、模拟下载的样例视频警告、下载 / 分析进度、失败原因与重新分析、剧本 / 运镜 / 产品与补充维度的结果、bot 评分表与入库审批入口），没有任务时可勾选补充维度手动发起拆解；新采集到的内容由服务端自动拆解，完整记录在视频分析页。
 */
import { ReloadOutlined, ScissorOutlined } from '@ant-design/icons'
import {
  ALL_VIDEO_ANALYSIS_ASPECTS,
  buildSocialBreakdownRequest,
  type SocialVideo,
  type VideoAnalysis,
  type VideoAnalysisAspect,
} from '@knowframe/shared'
import { Alert, App, Button, Empty, Flex, Spin, Typography } from 'antd'
import { useState } from 'react'
import { Link } from 'react-router'
import { ScorecardCard } from '@/components/ScorecardCard'
import {
  canRerunAnalysis,
  formatAnalysisSource,
  getAnalysisProgressText,
} from '@/components/video-analysis/analysis-status'
import {
  ANALYSIS_ASPECTS_HINT,
  AnalysisAspectsCheckbox,
} from '@/components/video-analysis/AnalysisAspectsCheckbox'
import { AnalysisResultView } from '@/components/video-analysis/AnalysisResultView'
import { AnalysisStatusTag } from '@/components/video-analysis/AnalysisStatusTag'
import { SimulatedMediaAlert } from '@/components/video-analysis/SimulatedMediaAlert'
import { getErrorMessage } from '@/lib/request'
import {
  useRerunSocialBreakdown,
  useSocialBreakdowns,
  useStartSocialBreakdown,
} from '../api/social-breakdown.api'
import { indexBreakdowns } from '../social-breakdown'

function StartBreakdown({ video }: { video: SocialVideo }): React.JSX.Element {
  const { message } = App.useApp()
  const [aspects, setAspects] = useState<VideoAnalysisAspect[]>([...ALL_VIDEO_ANALYSIS_ASPECTS])
  const start = useStartSocialBreakdown()

  const handleStart = async (): Promise<void> => {
    const built = buildSocialBreakdownRequest(video, aspects)
    if ('error' in built) {
      message.error(`这条内容不能拆解：${built.error}`)
      return
    }
    try {
      await start.mutateAsync(built.request)
      message.success('已发起拆解，下载视频后开始分析')
    } catch (error) {
      message.error(`发起拆解失败：${getErrorMessage(error)}`)
    }
  }

  return (
    <Flex vertical gap={12} align="flex-start">
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description="这条内容还没有拆解（采集时已有的内容不会自动拆解）"
      />
      <Typography.Text type="secondary">{ANALYSIS_ASPECTS_HINT}</Typography.Text>
      <AnalysisAspectsCheckbox value={aspects} onChange={setAspects} disabled={start.isPending} />
      <Button
        type="primary"
        icon={<ScissorOutlined />}
        loading={start.isPending}
        onClick={() => void handleStart()}
      >
        开始拆解
      </Button>
    </Flex>
  )
}

function BreakdownDetail({ analysis }: { analysis: VideoAnalysis }): React.JSX.Element {
  const rerun = useRerunSocialBreakdown()
  const progress = getAnalysisProgressText(analysis)

  return (
    <Flex vertical gap={12}>
      <Flex gap={8} align="center" wrap>
        <AnalysisStatusTag analysis={analysis} />
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {formatAnalysisSource(analysis)}
        </Typography.Text>
        <Link to={`/video-analysis?analysis=${analysis.id}`}>在视频分析中打开</Link>
        {canRerunAnalysis(analysis) && (
          <Button
            size="small"
            icon={<ReloadOutlined />}
            loading={rerun.isPending}
            onClick={() => rerun.mutate(analysis.id)}
          >
            重新分析
          </Button>
        )}
      </Flex>
      <SimulatedMediaAlert analysis={analysis} />
      {rerun.error && (
        <Alert type="error" showIcon title={`提交失败：${getErrorMessage(rerun.error)}`} />
      )}
      {progress && (
        <Alert type={analysis.interrupted ? 'warning' : 'info'} showIcon title={progress} />
      )}
      {analysis.status === 'failed' && analysis.error && (
        <Alert type="error" showIcon title={`拆解失败：${analysis.error}`} />
      )}
      {analysis.result && <AnalysisResultView result={analysis.result} />}
      {analysis.status === 'analyzed' && (
        <ScorecardCard review={analysis.review} subject="video-analysis" />
      )}
      {analysis.candidateId && (
        <Link to={`/knowledge-approvals?status=all&candidate=${analysis.candidateId}`}>
          查看入库审批
        </Link>
      )}
    </Flex>
  )
}

export function SocialVideoBreakdown({ video }: { video: SocialVideo }): React.JSX.Element {
  const { data, isLoading, error } = useSocialBreakdowns([video.id])
  if (isLoading) return <Spin />
  if (error && !data) {
    return <Alert type="error" showIcon title={`读取拆解失败：${getErrorMessage(error)}`} />
  }
  const analysis = indexBreakdowns(data?.items).get(video.id)
  return analysis ? <BreakdownDetail analysis={analysis} /> : <StartBreakdown video={video} />
}
