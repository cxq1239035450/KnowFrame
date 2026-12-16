/**
 * @file 工作台生成前审核与分组建议
 * @description 以实时队列状态展示送审进度，按素材、剧本、运镜汇总草稿与审核意见。建议抽屉沿用审核页的选择、上传和定向优化流程，不提交视频生成。
 */
import {
  CheckCircleFilled,
  EditOutlined,
  PictureOutlined,
  VideoCameraOutlined,
  WarningOutlined,
} from '@ant-design/icons'
import {
  BotReviewStatus,
  VideoMaterialNeedStatus,
  VideoRevisionTarget,
  type VideoGeneration,
} from '@knowframe/shared'
import { Button, Drawer, Tag, Tooltip } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import { useMaterialNeeds } from '../api/material-needs.api'
import { ProductionCheckList } from '../components/ProductionCheckList'
import { ReviewRunningStatus } from '../components/ReviewRunningStatus'
import { ReviewStaleAlert } from '../components/ReviewStaleAlert'
import { ReviewSuggestionList } from '../components/ReviewSuggestionList'
import { useProductionGate } from '../hooks/useProductionGate'
import { reviewStaleReasons } from '../production-review'
import { REVIEW_GROUP_TABS, type ScriptSuggestion } from '../script-review'
import { useCanvasEdit } from './canvas-edit'
import { useCanvasPanel } from './canvas-panel'
import { buildCanvasSegments, isLinkedGuide } from './canvas-segments'
import { reviewGateView } from './review-clips'

const GROUPS = ['materials', VideoRevisionTarget.SCRIPT, VideoRevisionTarget.CAMERA] as const
const ICONS = { materials: PictureOutlined, script: EditOutlined, camera: VideoCameraOutlined }

export function ReviewGateCard({
  generation: g,
}: {
  generation: VideoGeneration
}): React.JSX.Element {
  const open = useCanvasPanel()
  const { reviewTracking, submitReview, reviewSubmitting, reviewBlockReason } = useCanvasEdit()
  const [group, setGroup] = useState<ScriptSuggestion['group']>()
  const gate = useProductionGate(g, {
    attempt: g.attempt,
    ...(g.draftRevision !== undefined && { draftRevision: g.draftRevision }),
  })
  const needs = useMaterialNeeds(g.id)
  const failed =
    needs.data?.items.filter(item => item.status === VideoMaterialNeedStatus.FAILED) ?? []
  const segments = buildCanvasSegments(g.shots, g.clipSplitMode)
  const starts = segments.filter((s, i) => !i || !isLinkedGuide(s.entryGuide)).length
  const summaries = {
    materials: needs.isLoading
      ? '读取素材中'
      : needs.error
        ? '读取素材失败'
        : failed.length
          ? `${failed.length} 项拓展失败`
          : gate.materialsRunning
            ? '素材生成中'
            : g.productViewsConfirmed
              ? '设定已确认'
              : '待确认素材',
    script: `${g.shots.length} 镜 · ${g.durationSec} 秒`,
    camera: `${starts} 个独立起点`,
  }
  const block = reviewBlockReason ?? gate.reviewBlock
  const view = reviewGateView(g)
  const active = g.scriptReview.running || Boolean(reviewSubmitting)
  const card = g.scriptReview.scorecard
  const fresh = g.productionReviewCurrent && !active && !view.stale && view.score !== null
  const pending = fresh ? (reviewTracking?.outstanding.pending ?? []) : []
  const first = pending[0]?.group
  const reviewLabel = card || view.tone === 'error' ? '重新审核' : '提交分镜审核'

  return (
    <div
      className="kf-canvas-card kf-review-gate"
      data-wire-in="col3-gate"
      data-wire-out="col3-gate"
    >
      <div className="kf-canvas-card__head">
        <span className="kf-canvas-card__title">生成前双审</span>
        <Tag variant="filled" color={active ? 'processing' : view.tone} role="status">
          {active && !g.scriptReview.running ? '提交中' : view.title}
          {fresh && view.score !== null && ` · ${view.score} 分`}
        </Tag>
      </div>
      {active ? (
        <ReviewRunningStatus
          since={g.scriptReviewStartedAt ?? g.scriptReview.updatedAt}
          running={g.scriptReview.running}
          queued={g.scriptReview.status === BotReviewStatus.PENDING}
        />
      ) : (
        <>
          <div className="kf-review-gate__groups">
            {GROUPS.map(key => {
              const items = pending.filter(item => item.group === key)
              const item = items[0]
              const materials = key === 'materials'
              const assetProblem = materials && (failed.length > 0 || needs.isError)
              const passed = fresh && view.passed && !item && !assetProblem
              const Icon =
                assetProblem || item ? WarningOutlined : passed ? CheckCircleFilled : ICONS[key]
              const summary = item ? item.label : summaries[key]
              return (
                <div
                  key={key}
                  className="kf-review-gate__row"
                  data-tone={
                    assetProblem ? 'error' : item ? 'warning' : passed ? 'success' : undefined
                  }
                >
                  <Icon />
                  <strong>{REVIEW_GROUP_TABS[key]}</strong>
                  <Tooltip
                    title={
                      item?.detail ??
                      (materials && needs.error ? getErrorMessage(needs.error) : summary)
                    }
                  >
                    <span className="kf-review-gate__summary">{summary}</span>
                  </Tooltip>
                  {item ? (
                    <Button type="link" size="small" onClick={() => setGroup(key)}>
                      查看建议 {items.length}
                    </Button>
                  ) : materials && needs.isError ? (
                    <Button
                      type="link"
                      size="small"
                      loading={needs.isFetching}
                      onClick={() => void needs.refetch()}
                    >
                      重试
                    </Button>
                  ) : assetProblem ? (
                    <Button type="link" size="small" onClick={() => open({ view: 'materials' })}>
                      补充素材
                    </Button>
                  ) : (
                    <span>
                      {passed ? '通过' : fresh ? '暂无建议' : view.stale ? '待复审' : '待审核'}
                    </span>
                  )}
                </div>
              )
            })}
          </div>
          {view.tone === 'error' && g.scriptReview.error && (
            <div role="alert">{g.scriptReview.error}</div>
          )}
          <ReviewStaleAlert size="small" reasons={reviewStaleReasons(g)} />
        </>
      )}
      <ProductionCheckList
        issues={gate.issues}
        onShot={index =>
          document
            .querySelector(`[data-shot-index="${index}"]`)
            ?.scrollIntoView({ block: 'center' })
        }
      />
      <div className="kf-review-gate__actions">
        {first && (
          <Button type="primary" onClick={() => setGroup(first)}>
            处理审核建议
          </Button>
        )}
        {!active && (!fresh || !view.passed) && submitReview && (
          <Tooltip title={block}>
            <Button
              type={first ? 'default' : 'primary'}
              disabled={Boolean(block) || g.running}
              onClick={submitReview}
            >
              {reviewLabel}
            </Button>
          </Tooltip>
        )}
        <Button onClick={() => open({ view: 'review' })}>审核详情</Button>
      </div>
      {group && fresh && card && (
        <Drawer
          title="审核与优化"
          open
          size="min(560px, 100vw)"
          onClose={() => setGroup(undefined)}
        >
          <ReviewSuggestionList
            key={`${g.id}/${card.reviewedAt}`}
            generation={g}
            review={card}
            initialGroup={group}
            disabled={g.running || gate.materialsRunning}
            tracking={reviewTracking}
          />
        </Drawer>
      )}
    </div>
  )
}
