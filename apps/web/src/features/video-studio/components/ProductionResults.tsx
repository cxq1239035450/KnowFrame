/**
 * @file 镜头素材列表面板
 * @description 展示镜头版本与成片状态。工作台提供返回合成预览的入口，独立页面可打开视频剪辑，查询失败时可重试。
 */
import { useCanvasSurface } from '../canvas/canvas-surface'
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
  const canvas = useCanvasSurface()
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
          {!g.running && g.renderId && (
            <Button onClick={onEdit}>{canvas ? '返回合成预览' : '打开视频剪辑'}</Button>
          )}
        </Empty>
      )}
    </Card>
  )
}
