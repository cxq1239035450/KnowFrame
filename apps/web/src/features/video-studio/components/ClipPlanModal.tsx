/**
 * @file 生成镜头确认窗口
 * @description 先只读匹配已保存的素材，按四宫格指标卡与分段卡片清单展示新生成、复用、失败与待核对范围，顶部附带双审状态徽章；确认后才按并发上限和自动合成选项提交镜头队列。
 */
import {
  ScorecardVerdict,
  type RenderVideoRequest,
  type VideoFinish,
  type VideoGeneration,
} from '@knowframe/shared'
import { Alert, App, Button, Flex, Modal, Skeleton, Tag } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import { useClipPlan, useGenerateClips } from '../api/video-studio.api'
import { useCanvasSurface } from '../canvas/canvas-surface'
import { clipPlanSummary } from '../clip-plan'
import { useReviewGateConfirm } from '../hooks/useReviewGateConfirm'
import { isReviewNotPassedError, reviewGatePrompt } from '../review-gate'
import type { OutstandingSuggestions } from '../review-suggestion-status'
import { isLinked } from '../segment-guidance'
import { ClipPlanBody } from './ClipPlanBody'
import { UnhandledSuggestionsAlert } from './UnhandledSuggestionsAlert'
import '../production.css'

interface Props {
  generation: VideoGeneration
  body: RenderVideoRequest
  outstanding?: OutstandingSuggestions
  onClose: () => void
  onSubmitted: () => void
}

export function ClipPlanModal({
  generation,
  body,
  outstanding,
  onClose,
  onSubmitted,
}: Props): React.JSX.Element {
  const { message } = App.useApp()
  const [parallelism, setParallelism] = useState(1)
  const canvas = useCanvasSurface()
  const [auto, setAuto] = useState(false)
  const [finish, setFinish] = useState<VideoFinish>(generation.edit?.finish ?? {})
  const [selected, setSelected] = useState<string[]>([])
  const { data, error, isFetching, refetch } = useClipPlan(generation.id, {
    ...body,
    regenerateClipIds: selected,
  })
  const render = useGenerateClips()
  const confirmReviewGate = useReviewGateConfirm()
  const review = generation.scriptReview.scorecard
  const summary = data && clipPlanSummary(data, selected)
  const shots = body.shots ?? generation.shots
  const roots = data?.items.filter(item => !isLinked(shots[item.shotIndex]?.entryGuide)).length ?? 0
  const paid = summary?.approvedNewShotIndices.length ?? 0
  const maxLanes = Math.max(1, Math.min(roots, paid))
  const lanes = Math.min(parallelism, maxLanes)
  const seconds =
    data?.items
      .filter(item => summary?.approvedNewShotIndices.includes(item.shotIndex))
      .reduce((sum, item) => sum + item.durationSec, 0) ?? 0
  const overBudget = Boolean(data?.maxNewSeconds !== undefined && seconds > data.maxNewSeconds)
  const blocked =
    overBudget || !summary || !!error || isFetching || summary.failed > 0 || render.isPending

  const send = async (accept: boolean): Promise<void> => {
    if (!summary) return
    try {
      await render.mutateAsync({
        id: generation.id,
        body: {
          ...body,
          ...(lanes > 1 && { parallelism: lanes }),
          ...(auto && { autoEdit: finish }),
          regenerateClipIds: summary.regenerateClipIds,
          approvedNewShotIndices: summary.approvedNewShotIndices,
          ...(accept && { skipReview: true }),
        },
      })
      message.success('任务已提交，可在生成结果中查看进度')
      onSubmitted()
    } catch (err) {
      if (!accept && isReviewNotPassedError(err)) {
        const prompt = reviewGatePrompt(generation)
        confirmReviewGate(
          prompt ?? {
            kind: 'verdict',
            verdict: getErrorMessage(err),
            score: null,
            issues: [],
            more: 0,
          },
          () => send(true),
        )
        return
      }
      message.error(getErrorMessage(err))
      void refetch()
    }
  }

  const submit = async (): Promise<void> => {
    if (blocked || !summary) return
    const prompt = reviewGatePrompt(generation)
    if (prompt) confirmReviewGate(prompt, () => send(true))
    else await send(false)
  }

  const reviewBadge = review ? (
    <Tag
      variant="filled"
      color={
        generation.productionReviewCurrent && review.verdict === ScorecardVerdict.PASS
          ? 'success'
          : generation.productionReviewCurrent
            ? 'warning'
            : 'default'
      }
      style={{ marginInlineEnd: 24, fontWeight: 500 }}
    >
      双审 {review.score} 分
      {!generation.productionReviewCurrent
        ? ' · 已过期'
        : review.verdict === ScorecardVerdict.PASS
          ? ' · 已通过'
          : ' · 待优化'}
    </Tag>
  ) : null

  const footerStatus = error
    ? '计划读取失败'
    : isFetching || !summary || !data
      ? '正在核对生成计划…'
      : overBudget
        ? '超出单次生成时长上限，请调整计划'
        : summary.failed
          ? '请先勾选要重试的失败片段'
          : `独立起点 ${roots} 路${maxLanes > 1 ? `（并发 ${lanes} 路）` : ''} · 自动合成：${auto ? '已勾选' : '未勾选'}`

  return (
    <Modal
      open
      width={720}
      title={
        <div className="video-plan-header">
          <div className="video-plan-header__main">
            <span className="video-plan-header__title">确认视频生成计划</span>
            {reviewBadge}
          </div>
          <span className="video-plan-header__sub">
            按智能分段与连续运镜依赖自动识别已保存复用片段，确认后提交队列
          </span>
        </div>
      }
      cancelText={canvas ? '返回画布修改' : '返回调整'}
      centered
      className="video-plan-modal"
      footer={(_, { CancelBtn, OkBtn }) => (
        <div className="video-plan-footer">
          <div role="status" className="video-plan-footer__meta">
            {footerStatus}
          </div>
          <Flex wrap gap={8} justify="end">
            <CancelBtn />
            <OkBtn />
          </Flex>
        </div>
      )}
      okText={
        !summary
          ? '确认生成'
          : summary.failed
            ? '等待选择'
            : paid
              ? `确认生成 ${paid} 段（${seconds} 秒）`
              : summary.pending + summary.unknown > 0
                ? auto
                  ? '继续查单并合成'
                  : '继续查询生成进度'
                : auto
                  ? '复用素材并合成'
                  : '使用已有片段'
      }
      okButtonProps={{ disabled: blocked }}
      confirmLoading={render.isPending}
      cancelButtonProps={{ disabled: render.isPending }}
      closable={!render.isPending}
      onCancel={() => {
        if (!render.isPending) onClose()
      }}
      onOk={submit}
    >
      <Flex vertical gap={12}>
        <UnhandledSuggestionsAlert review={review} outstanding={outstanding} />
        {error ? (
          <Alert
            type="error"
            showIcon
            title={getErrorMessage(error)}
            action={<Button onClick={() => void refetch()}>重试</Button>}
          />
        ) : !data || !summary ? (
          <Skeleton active paragraph={{ rows: 4 }} />
        ) : (
          <ClipPlanBody
            generation={generation}
            body={body}
            data={data}
            summary={summary}
            roots={roots}
            maxLanes={maxLanes}
            lanes={lanes}
            seconds={seconds}
            overBudget={overBudget}
            auto={auto}
            finish={finish}
            selected={selected}
            pending={render.isPending}
            onParallelismChange={setParallelism}
            onAutoChange={setAuto}
            onFinishChange={setFinish}
            onToggleClip={(id, checked) =>
              setSelected(prev => (checked ? [...prev, id] : prev.filter(v => v !== id)))
            }
          />
        )}
      </Flex>
    </Modal>
  )
}
