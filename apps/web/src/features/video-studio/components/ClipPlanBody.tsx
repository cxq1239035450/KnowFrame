/**
 * @file 生成计划详情区
 * @description 以四宫格语义指标卡（通道规格、原声与引导、已保存复用、本次提交生成）、卡片化分段清单与底部紧凑调度开关区展示生成计划详情；不含单价估算输入与计费免责声明文案。
 */
import {
  type RenderVideoRequest,
  type VideoClipPlan,
  VideoClipGuideMode,
  VideoClipPlanAction,
  type VideoFinish,
  type VideoGeneration,
} from '@knowframe/shared'
import { Alert, Checkbox, Flex, Segmented, Typography } from 'antd'
import type React from 'react'
import { useCanvasSurface } from '../canvas/canvas-surface'
import type { clipPlanSummary } from '../clip-plan'
import { firstFrameNotice } from '../clip-segments'
import { CLIP_GUIDE_MODE_META, CLIP_SPLIT_MODE_META, formatClipSpec } from '../video-clips'
import { ClipPlanList } from './ClipPlanList'
import { FinishOptions } from './FinishOptions'

interface Props {
  generation: VideoGeneration
  body: RenderVideoRequest
  data: VideoClipPlan
  summary: ReturnType<typeof clipPlanSummary>
  roots: number
  maxLanes: number
  lanes: number
  seconds: number
  overBudget: boolean
  auto: boolean
  finish: VideoFinish
  selected: string[]
  pending: boolean
  onParallelismChange: (lanes: number) => void
  onAutoChange: (auto: boolean) => void
  onFinishChange: (finish: VideoFinish) => void
  onToggleClip: (id: string, checked: boolean) => void
}

export function ClipPlanBody({
  generation,
  body,
  data,
  summary,
  roots,
  maxLanes,
  lanes,
  seconds,
  overBudget,
  auto,
  finish,
  selected,
  pending,
  onParallelismChange,
  onAutoChange,
  onFinishChange,
  onToggleClip,
}: Props): React.JSX.Element {
  const canvas = useCanvasSurface()
  const shots = body.shots ?? generation.shots
  const paidCount = summary.approvedNewShotIndices.length
  const reusedSeconds = data.items
    .filter(
      item =>
        item.action === VideoClipPlanAction.REUSE &&
        !(item.clipId && selected.includes(item.clipId)),
    )
    .reduce((sum, item) => sum + item.durationSec, 0)
  const inFlightCount = summary.pending + summary.unknown

  return (
    <Flex vertical gap={12}>
      <div className="video-plan-kpis" aria-live="polite">
        <div className="video-plan-kpi">
          <span className="video-plan-kpi__label">生成通道与规格</span>
          <strong className="video-plan-kpi__value">
            {formatClipSpec({ resolution: body.clipResolution, model: body.clipModel })}
          </strong>
          <span className="video-plan-kpi__sub">
            {body.clipSplitMode ? CLIP_SPLIT_MODE_META[body.clipSplitMode].label : '默认分段'}
          </span>
        </div>

        <div className={'video-plan-kpi' + (body.clipAudio ? ' video-plan-kpi--teal' : '')}>
          <span className="video-plan-kpi__label">原生声音</span>
          <strong className="video-plan-kpi__value">
            {body.clipAudio ? '开启原生环境音' : '静音画面素材'}
          </strong>
          <span className="video-plan-kpi__sub">
            {body.clipGuideMode ? CLIP_GUIDE_MODE_META[body.clipGuideMode].label : '参考图优先'}
          </span>
        </div>

        <div className={'video-plan-kpi' + (summary.reuse > 0 ? ' video-plan-kpi--green' : '')}>
          <span className="video-plan-kpi__label">已保存素材复用</span>
          <strong className="video-plan-kpi__value">
            {summary.reuse} 段{reusedSeconds > 0 ? `（省 ${reusedSeconds}s）` : ''}
          </strong>
          <span className="video-plan-kpi__sub">
            {inFlightCount > 0
              ? `在途/待核对 ${inFlightCount} 段`
              : `${shots.length} 镜 → ${data.items.length} 段素材`}
          </span>
        </div>

        <div className="video-plan-kpi video-plan-kpi--blue">
          <span className="video-plan-kpi__label">本次提交生成</span>
          <strong className="video-plan-kpi__value">
            {paidCount} 段 · 共 {seconds} 秒
          </strong>
          <span className="video-plan-kpi__sub">
            {summary.regenerateClipIds.length > 0
              ? `新生成 ${summary.create} 段 · 重做 ${summary.regenerateClipIds.length} 段`
              : `目标成片 ${generation.durationSec} 秒`}
          </span>
        </div>
      </div>

      {body.clipGuideMode === VideoClipGuideMode.FIRST_FRAME && data.items[0] && (
        <Alert type="warning" showIcon title={firstFrameNotice(data.items[0])} />
      )}
      {canvas && canvas.bindings.size > 0 && (
        <Alert
          type="info"
          showIcon
          title="参考视频仅使用已有分析结果，只有已应用到当前分镜的内容会参与生成。"
        />
      )}

      <ClipPlanList
        items={data.items}
        shots={shots}
        selected={selected}
        disabled={pending}
        onToggle={onToggleClip}
      />

      {!!summary.failed && (
        <Alert
          type="warning"
          showIcon
          title="部分片段上次生成失败，请勾选需要重试的片段后再提交。"
        />
      )}
      {!!summary.unknown && (
        <Alert type="warning" showIcon title="已有提交结果待核对，系统会先核对在途任务状态。" />
      )}
      {data.maxNewSeconds !== undefined && (
        <Alert
          showIcon
          type={overBudget ? 'error' : 'info'}
          title={
            '企业单次新增上限 ' +
            data.maxNewSeconds +
            ' 秒' +
            (overBudget ? '，当前超出 ' + (seconds - data.maxNewSeconds) + ' 秒，请调整计划' : '')
          }
        />
      )}

      <div className="video-plan-controls">
        <Flex align="center" justify="space-between" wrap gap={10}>
          {maxLanes > 1 ? (
            <Flex align="center" wrap gap={8}>
              <Typography.Text strong style={{ fontSize: 13 }}>
                独立片段并发度（{roots} 路起点）
              </Typography.Text>
              <Segmented
                size="small"
                value={lanes}
                disabled={pending}
                onChange={onParallelismChange}
                options={[
                  { value: 1, label: '串行' },
                  { value: 2, label: '并发 2' },
                  { value: 3, label: '并发 3', disabled: maxLanes < 3 },
                ]}
              />
            </Flex>
          ) : null}
          <Checkbox
            checked={auto}
            disabled={pending}
            onChange={e => onAutoChange(e.target.checked)}
          >
            {canvas
              ? '镜头齐备后自动触发 FFmpeg 合成（沿用现有包装设置）'
              : '镜头齐备后自动触发成片合成（沿用字幕与原声设置）'}
          </Checkbox>
        </Flex>
        {(shots.some(s => s.entryGuide) || summary.sourceSeconds > generation.durationSec) && (
          <div className="video-plan-controls__hint">
            {[
              shots.some(s => s.entryGuide) && '更改上游素材时将自动同步更新依赖末帧的连续运镜片段',
              summary.sourceSeconds > generation.durationSec &&
                '单段最短生成 2 秒，合成成片时自动按分镜时长精准裁剪',
            ]
              .filter(Boolean)
              .join('；')}
          </div>
        )}
        {auto && !canvas && (
          <FinishOptions value={finish} disabled={pending} onChange={onFinishChange} />
        )}
      </div>
    </Flex>
  )
}
