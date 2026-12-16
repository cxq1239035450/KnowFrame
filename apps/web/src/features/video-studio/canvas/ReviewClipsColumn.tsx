/**
 * @file 画布审核与镜头版本列
 * @description 汇总审核、待生成分段及可选的已保存素材，向工作台传递按段选用的版本。重做与付费提交仍由生成计划处理。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { Alert, Button, Empty, Skeleton, Tooltip } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useVideoClips } from '../api/video-studio.api'
import { useCanvasEdit } from './canvas-edit'
import { useCanvasPanel } from './canvas-panel'
import { ClipPendingCard } from './ClipPendingCard'
import { ClipVersionCard } from './ClipVersionCard'
import { ReviewGateCard } from './ReviewGateCard'
import { clipSlots, isSlotReady, summarizeClipSlots } from './review-clips'
import './review-clips-column.css'

interface ReviewClipsProps {
  generation: VideoGeneration
  selectedClipIds?: readonly string[]
  onSelectClip?: (segmentIndex: number, clipId: string) => void
}

function ClipsSection({
  generation: g,
  selectedClipIds,
  onSelectClip,
}: ReviewClipsProps): React.JSX.Element {
  const { data, isLoading, error, refetch, isFetching } = useVideoClips(g.id, g.running, g.attempt)
  const { openClipPlan, planBlockReason, reviewSubmitting } = useCanvasEdit()
  const openPanel = useCanvasPanel()
  if (!g.shots.length)
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="脚本生成后显示镜头分段" />
  if (isLoading) return <Skeleton active paragraph={{ rows: 4 }} />
  if (error || !data)
    return (
      <Alert
        type="error"
        showIcon
        title={error ? getErrorMessage(error) : '镜头素材加载失败'}
        action={
          <Button size="small" loading={isFetching} onClick={() => void refetch()}>
            重试
          </Button>
        }
      />
    )
  const slots = clipSlots(g, data)
  const { ready, total, pending, pendingSeconds } = summarizeClipSlots(slots)
  return (
    <div className="kf-canvas-card kf-clip-slots">
      <div className="kf-canvas-card__head">
        <span className="kf-canvas-card__title">{ready ? '镜头版本' : '待生成镜头'}</span>
        <span className="kf-canvas-meta">
          已就绪 {ready} / {total}
        </span>
      </div>
      {slots.filter(isSlotReady).map(slot => (
        <ClipVersionCard
          key={slot.order}
          slot={slot}
          selectedClipId={selectedClipIds?.[slot.order - 1]}
          onSelectClip={onSelectClip}
        />
      ))}
      {pending.length ? <ClipPendingCard slots={pending} seconds={pendingSeconds} /> : null}
      <Tooltip title={planBlockReason ?? (ready > 0 ? '在生成计划中选择重做分段' : undefined)}>
        <Button
          block
          type={g.productionReviewCurrent && !ready ? 'primary' : 'default'}
          disabled={g.running || g.scriptReview.running || reviewSubmitting}
          onClick={() => (openClipPlan ? openClipPlan() : openPanel({ view: 'review' }))}
        >
          {ready ? '查看生成计划与重做' : '查看生成计划'}
        </Button>
      </Tooltip>
    </div>
  )
}

export function ReviewClipsColumn(props: ReviewClipsProps): React.JSX.Element {
  return (
    <section className="kf-canvas-col kf-review-clips-col">
      <header className="kf-canvas-col__head">
        <h2 className="kf-canvas-col__title">
          <span>03</span>Bot 双审与镜头版本
        </h2>
        <span className="kf-canvas-col__extra">素材可复用</span>
      </header>
      <div className="kf-canvas-col__body">
        <ReviewGateCard
          key={`${props.generation.id}/${props.generation.scriptReview.updatedAt}`}
          generation={props.generation}
        />
        <ClipsSection {...props} />
      </div>
    </section>
  )
}
