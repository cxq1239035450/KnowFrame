/**
 * @file 生成任务状态标签
 * @description 展示生成任务的当前状态；执行中显示旋转图标，中断单独标出。
 */
import { SyncOutlined } from '@ant-design/icons'
import type { VideoGeneration } from '@knowframe/shared'
import { Tag } from 'antd'
import { getGenerationBadge } from '../generation-status'

export function GenerationStatusTag({
  generation,
}: {
  generation: Pick<VideoGeneration, 'status' | 'running' | 'interrupted'>
}): React.JSX.Element {
  const { label, color } = getGenerationBadge(generation)
  return (
    <Tag color={color} icon={generation.running ? <SyncOutlined spin /> : undefined}>
      {label}
    </Tag>
  )
}
