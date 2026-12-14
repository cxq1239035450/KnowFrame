/**
 * @file 镜头素材列表面板
 * @description 展示当前任务的所有镜头版本，兼容只有成片的旧任务（提供打开剪辑的次按钮），失败时允许单独重试素材查询。
 */
import { type VideoGeneration, videoClipSegments } from '@knowframe/shared'
import { Alert, Button, Card, Empty, Skeleton } from 'antd'
import { getErrorMessage } from '@/lib/request'
import type { useVideoClips } from '../api/video-studio.api'
import { ClipProgressTable } from './ClipProgressTable'

export function ProductionResults({
  generation: g,
  clips,
  onEdit,
}: {
  generation: VideoGeneration
  clips: ReturnType<typeof useVideoClips>
  onEdit: () => void
}): React.JSX.Element {
  return (
    <Card size="small">
      {clips.error ? (
        <Alert
          type="error"
          showIcon
          title={getErrorMessage(clips.error)}
          action={<Button onClick={() => void clips.refetch()}>重试</Button>}
        />
      ) : clips.isLoading ? (
        <Skeleton active />
      ) : clips.data?.length ? (
        <ClipProgressTable
          clips={clips.data}
          segments={videoClipSegments(g.shots, g.clipSplitMode)}
        />
      ) : (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            g.running ? '正在准备素材…' : g.renderId ? '已有历史成片。' : '尚未生成镜头素材。'
          }
        >
          {!g.running && g.renderId && <Button onClick={onEdit}>打开视频剪辑</Button>}
        </Empty>
      )}
    </Card>
  )
}
