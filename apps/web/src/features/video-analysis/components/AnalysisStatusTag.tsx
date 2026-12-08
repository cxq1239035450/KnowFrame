/**
 * @file 视频分析状态标签
 * @description 展示分析任务的状态；执行中显示旋转图标，中断单独标出。
 */
import { SyncOutlined } from '@ant-design/icons'
import type { VideoAnalysis } from '@knowframe/shared'
import { Tag } from 'antd'
import { getAnalysisBadge } from '../analysis-status'

export function AnalysisStatusTag({
  analysis,
}: {
  analysis: Pick<VideoAnalysis, 'status' | 'running' | 'interrupted'>
}): React.JSX.Element {
  const { label, color } = getAnalysisBadge(analysis)
  return (
    <Tag color={color} icon={analysis.running ? <SyncOutlined spin /> : undefined}>
      {label}
    </Tag>
  )
}
