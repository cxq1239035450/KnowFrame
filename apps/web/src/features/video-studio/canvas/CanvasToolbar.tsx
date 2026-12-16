/**
 * @file 视频生成工作台顶部操作栏
 * @description 展示任务与草稿状态，切换工作台任务并提供新建、创作助手、生成计划和退出入口。
 */
import type { VideoGeneration, VideoClip } from '@knowframe/shared'
import { useNavigate } from 'react-router'
import { VIDEO_CANVAS_PATH } from '@/app/navigation'
import type { CanvasProductionController } from './useCanvasProductionActions'
import type { CanvasSegment } from './canvas-segments'
import { PlusOutlined, RobotOutlined } from '@ant-design/icons'
import { Button, Tag, Tooltip } from 'antd'
import { reviewStaleReasons } from '../production-review'
import { ASPECT_RATIO_LABELS } from '../publish-options'
import { placementLabel } from '../video-publication'
import { CanvasExitButton } from './CanvasExitButton'
import { CanvasTaskSwitcher } from './CanvasTaskSwitcher'
import { pendingSeconds, pendingSegments } from './canvas-timeline'

interface Props {
  generation: VideoGeneration
  clips: VideoClip[]
  segments: CanvasSegment[]
  production: CanvasProductionController
  copilotOpen: boolean
  onToggleCopilot: () => void
  onCreate: () => void
}
export function CanvasToolbar({
  generation,
  clips,
  segments,
  production,
  copilotOpen,
  onToggleCopilot,
  onCreate,
}: Props): React.JSX.Element {
  const navigate = useNavigate()
  const pendingCount = pendingSegments(segments, clips).length
  const pending = pendingSeconds(segments, clips)
  const staleReasons = reviewStaleReasons(generation)
  const meta = [
    ASPECT_RATIO_LABELS[generation.aspectRatio],
    `${generation.durationSec}s`,
    placementLabel(generation.placement),
    generation.draftRevision === undefined ? undefined : `草稿 v${generation.draftRevision}`,
  ]

  return (
    <header className="kf-canvas-bar">
      <span className="kf-canvas-bar__title" title={generation.title ?? '未命名任务'}>
        {generation.title ?? '未命名任务'}
      </span>
      <CanvasTaskSwitcher
        current={generation}
        onSelect={id => void navigate(`${VIDEO_CANVAS_PATH}?generation=${id}`)}
      />
      <Tag variant="filled" className="kf-canvas-bar__meta">
        {meta.filter(Boolean).join(' · ')}
      </Tag>
      <span className="kf-canvas-bar__spacer" />
      <Button icon={<PlusOutlined />} onClick={onCreate}>
        新建脚本
      </Button>
      <Button
        icon={<RobotOutlined />}
        type={copilotOpen ? 'primary' : 'default'}
        ghost={copilotOpen}
        onClick={onToggleCopilot}
      >
        创作助手
      </Button>
      {staleReasons.length > 0 && (
        <Tooltip
          title={`审核已过期：${staleReasons.join('；')}。可重新审核，或在生成计划中确认跳过审核`}
        >
          <Tag color="warning" variant="filled" className="kf-canvas-bar__meta">
            审核已过期
          </Tag>
        </Tooltip>
      )}
      <Tooltip title={production.planBlockReason}>
        <Button
          type="primary"
          className="kf-canvas-bar__plan"
          disabled={production.reviewSubmitting}
          onClick={production.openClipPlan}
        >
          {production.reviewSubmitting ? (
            '审核进行中'
          ) : pending > 0 ? (
            <span>
              查看生成计划
              <span className="kf-canvas-bar__pending">
                （待生成 {pendingCount} 段 · {pending}s）
              </span>
            </span>
          ) : (
            '查看生成计划'
          )}
        </Button>
      </Tooltip>
      <CanvasExitButton generationId={generation.id} />
    </header>
  )
}
