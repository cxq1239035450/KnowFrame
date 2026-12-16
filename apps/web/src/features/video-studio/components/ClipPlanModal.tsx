/**
 * @file 生成镜头确认窗口
 * @description 先只读匹配已保存的素材，按实际分段展示新生成、复用、失败与待核对的请求；审核建议仍待处理或被忽略时列出简短清单供用户确认。提交出错时保留用户已勾选的重做项，只有最终确认才按并发上限和自动合成选项提交任务；未审核、审核已过期或结论不是通过时先弹窗说明情况，用户确认跳过审核才带 skipReview 提交，服务端以审核未通过拒绝时同样弹窗确认后重试。
 */
import { type VideoGeneration, type VideoFinish, type RenderVideoRequest } from '@knowframe/shared'
import { Alert, App, Button, Flex, Modal, Skeleton, Typography } from 'antd'
import { useCanvasSurface } from '../canvas/canvas-surface'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import { useClipPlan, useGenerateClips } from '../api/video-studio.api'
import { clipPlanSummary } from '../clip-plan'
import { useReviewGateConfirm } from '../hooks/useReviewGateConfirm'
import { isReviewNotPassedError, reviewGatePrompt } from '../review-gate'
import type { OutstandingSuggestions } from '../review-suggestion-status'
import { isLinked } from '../segment-guidance'
import { formatClipSpec, CLIP_GUIDE_MODE_META, CLIP_SPLIT_MODE_META } from '../video-clips'
import { ClipPlanBody } from './ClipPlanBody'
import { UnhandledSuggestionsAlert } from './UnhandledSuggestionsAlert'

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
  const [rate, setRate] = useState<number | null>(null)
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

  return (
    <Modal
      open
      width={canvas ? 930 : 660}
      title="确认视频生成计划"
      cancelText="返回调整"
      centered
      className="video-plan-modal"
      footer={(_, { CancelBtn, OkBtn }) => (
        <div className="video-plan-footer">
          <div role="status">
            {error
              ? '计划读取失败'
              : isFetching || !summary
                ? '正在核对生成计划…'
                : overBudget
                  ? '超出企业计费上限，请调整计划'
                  : summary.failed
                    ? '请先勾选要重试的失败片段'
                    : seconds
                      ? '本次可能计费 ' + seconds + ' 秒'
                      : '本次不新增计费秒数'}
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
              ? '确认生成 ' + paid + ' 段（' + seconds + ' 秒）'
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
        <Typography.Text type="secondary">
          {[
            formatClipSpec({ resolution: body.clipResolution, model: body.clipModel }),
            body.clipSplitMode && CLIP_SPLIT_MODE_META[body.clipSplitMode].label,
            body.clipGuideMode && CLIP_GUIDE_MODE_META[body.clipGuideMode].label,
            body.clipAudio ? '含原声' : '静音',
          ]
            .filter(Boolean)
            .join(' · ')}
        </Typography.Text>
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
            rate={rate}
            selected={selected}
            pending={render.isPending}
            onParallelismChange={setParallelism}
            onAutoChange={setAuto}
            onFinishChange={setFinish}
            onRateChange={setRate}
            onToggleClip={(id, checked) =>
              setSelected(prev => (checked ? [...prev, id] : prev.filter(v => v !== id)))
            }
          />
        )}
      </Flex>
    </Modal>
  )
}
