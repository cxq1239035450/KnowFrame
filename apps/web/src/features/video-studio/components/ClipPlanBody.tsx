/**
 * @file 生成计划详情区
 * @description 汇总待生成、重做、复用和费用。在工作台标明视频参考的范围，包装调整只在独立生产页展示。
 */
import {
  type RenderVideoRequest,
  type VideoClipPlan,
  VideoClipGuideMode,
  type VideoFinish,
  type VideoGeneration,
} from '@knowframe/shared'
import { Alert, Checkbox, Flex, InputNumber, Segmented, Typography } from 'antd'
import type React from 'react'
import type { clipPlanSummary } from '../clip-plan'
import { firstFrameNotice } from '../clip-segments'
import { ClipPlanList } from './ClipPlanList'
import { useCanvasSurface } from '../canvas/canvas-surface'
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
  rate: number | null
  selected: string[]
  pending: boolean
  onParallelismChange: (lanes: number) => void
  onAutoChange: (auto: boolean) => void
  onFinishChange: (finish: VideoFinish) => void
  onRateChange: (rate: number | null) => void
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
  rate,
  selected,
  pending,
  onParallelismChange,
  onAutoChange,
  onFinishChange,
  onRateChange,
  onToggleClip,
}: Props): React.JSX.Element {
  const canvas = useCanvasSurface()
  const shots = body.shots ?? generation.shots
  return (
    <>
      {canvas && (
        <div className="kf-plan-stats">
          {[
            ['新生成', summary.create + ' 段'],
            ['重做', summary.regenerateClipIds.length + ' 段'],
            ['复用', summary.reuse + ' 段'],
            ['待核对', summary.pending + summary.unknown + ' 段'],
            ['新增时长', seconds + ' 秒'],
          ].map(([label, value]) => (
            <div key={label}>
              {label}
              <strong>{value}</strong>
            </div>
          ))}
        </div>
      )}
      {!canvas && (
        <Typography.Text strong aria-live="polite">
          新生成 {summary.create} 段 · 重做 {summary.regenerateClipIds.length} 段 · 复用{' '}
          {summary.reuse} 段
          {summary.pending + summary.unknown > 0
            ? ' · 继续核对或处理 ' + (summary.pending + summary.unknown) + ' 段'
            : ''}
        </Typography.Text>
      )}
      <div>
        <strong>
          {shots.length} 个分镜 → {data.items.length} 段素材
        </strong>{' '}
        · 目标成片 {generation.durationSec} 秒 · 素材共 {summary.sourceSeconds} 秒
        {body.clipGuideMode === VideoClipGuideMode.FIRST_FRAME && data.items[0] && (
          <div>
            <Typography.Text type="warning">{firstFrameNotice(data.items[0])}</Typography.Text>
          </div>
        )}
        {data.items.some(item => item.shotEndIndex !== undefined) && (
          <div>勾选重做或重试时，同一段内的镜头会一起重新生成。</div>
        )}
        {summary.sourceSeconds > generation.durationSec && (
          <div>
            <Typography.Text type="secondary">
              每段素材向上取整到秒，最短 2 秒。合成时会按分镜时长裁剪。
            </Typography.Text>
          </div>
        )}
      </div>
      {shots.some(s => s.entryGuide) && (
        <Typography.Text type="secondary">
          更改上游素材会重新计算依赖末帧的片段。请核对下方新增范围。
        </Typography.Text>
      )}
      {canvas && canvas.bindings.size > 0 && (
        <Alert
          type="info"
          showIcon
          title="参考视频仅使用已有分析结果，原片输入 0 秒。只有已应用到当前分镜的内容会参与生成。"
        />
      )}
      {maxLanes > 1 && (
        <Flex vertical gap={6}>
          <Flex align="center" wrap gap={10}>
            <Typography.Text strong>独立片段调度</Typography.Text>
            <Segmented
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
          <Typography.Text type="secondary">
            {roots}{' '}
            个独立起点。先查单再提交，依赖段等待上游。并发会同时占用服务商额度，遇错将等在途任务收尾。
          </Typography.Text>
        </Flex>
      )}
      <Checkbox checked={auto} disabled={pending} onChange={e => onAutoChange(e.target.checked)}>
        {canvas
          ? '生成完成后按本次计划自动合成，沿用现有包装设置'
          : '生成完成后自动合成，沿用已保存的字幕和原声设置'}
      </Checkbox>
      {auto && !canvas && (
        <FinishOptions value={finish} disabled={pending} onChange={onFinishChange} />
      )}
      <ClipPlanList
        items={data.items}
        shots={shots}
        selected={selected}
        disabled={pending}
        onToggle={onToggleClip}
      />
      {!!summary.failed && (
        <Alert type="warning" showIcon title="部分片段上次生成失败。勾选重试后可能再次计费。" />
      )}
      {!!summary.unknown && (
        <Alert
          type="warning"
          showIcon
          title="已有提交结果待核对，系统会先核对任务，不会自动重复付费。"
        />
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
      <Flex gap={8} align="center" wrap>
        {!!seconds && <Typography.Text>估算费用（可选）</Typography.Text>}
        {!!seconds && (
          <InputNumber
            aria-label="每秒单价"
            placeholder="每秒单价"
            min={0}
            precision={4}
            value={rate}
            onChange={onRateChange}
            style={{ width: 120 }}
          />
        )}
        {!!seconds && rate !== null && (
          <Typography.Text>
            预计 {Number((seconds * rate).toFixed(4))}（按输入单价）
          </Typography.Text>
        )}
      </Flex>
      <Typography.Text type="secondary">
        新生成、重试和重做可能产生费用，实际计费以服务商为准。确认后才会提交。
      </Typography.Text>
    </>
  )
}
