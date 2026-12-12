/**
 * @file 视频分析校验材料与入库内容
 * @description 纯函数：把视频信息、爆款内容的平台数据、用户关注点、关键帧时间点与分析结果按剧本、运镜、产品三个主维度与分镜、补充维度（按突出程度从高到低排列并标注）整理为交给 bot 校验的 Markdown 材料（叙事段落与镜头带 [T0:03–0:08] 时间码供评分表定位，有小数秒时精确到 0.1 秒，附内容标签），以及提交入库审批的可读 Markdown 正文（不带校验编号与标签）。早期结果没有运镜维度时注明。
 */
import {
  ASPECT_PROMINENCE_LABELS,
  ASPECT_PROMINENCE_ORDER,
  SOCIAL_PLACEMENT_LABELS,
  VIDEO_ANALYSIS_ASPECT_LABELS,
  type VideoAnalysisAspectInsight,
  type VideoAnalysisReference,
  type VideoAnalysisResult,
} from '@knowframe/shared'
import { describeDuration, describeReferenceMetrics, describeSize } from './analysis-prompt'
import { formatClock } from './video-frames'

export interface AnalysisDocumentInput {
  title: string
  sourceUrl: string | null
  note: string | null
  durationSec: number | null
  width: number | null
  height: number | null
  /** 爆款内容的平台数据；上传或普通链接为 null */
  reference: VideoAnalysisReference | null
  result: VideoAnalysisResult
}

export interface AnalysisReviewMaterialInput extends AnalysisDocumentInput {
  /** Agent 分析时查看的关键帧时间点（秒） */
  frameTimes: readonly number[]
}

interface SectionOptions {
  heading: string
  /** 时间码带 T 前缀与方括号，供 bot 评分表的 ref 引用 */
  refs: boolean
  tags: boolean
}

/** 有小数秒时精确到 0.1 秒：短视频的段落与镜头常在 1 秒以内，取整会让时间码与描述对不上 */
export function segmentTimecode(segment: { startSec: number; endSec: number }): string {
  const tenths = !Number.isInteger(segment.startSec) || !Number.isInteger(segment.endSec)
  return `${formatClock(segment.startSec, { tenths })}–${formatClock(segment.endSec, { tenths })}`
}

/** 突出程度从高到低，同级保持固定顺序 */
export function sortAspectsByProminence(
  aspects: readonly VideoAnalysisAspectInsight[],
): VideoAnalysisAspectInsight[] {
  return [...aspects].sort(
    (a, b) => ASPECT_PROMINENCE_ORDER[a.prominence] - ASPECT_PROMINENCE_ORDER[b.prominence],
  )
}

const numbered = (items: readonly string[], empty: string): string[] =>
  items.length > 0 ? items.map((item, index) => `${index + 1}. ${item}`) : [empty]

const tableCell = (value: string | null): string =>
  value ? value.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ') : '—'

function productLines(product: VideoAnalysisResult['product']): string[] {
  const identity = product.present
    ? [
        `- 产品：${product.name ?? '无法从关键帧判断'}；品类：${product.category ?? '无法从关键帧判断'}`,
        '- 卖点：',
        ...numbered(product.sellingPoints, '无').map(line => `  ${line}`),
      ]
    : ['- 视频中没有出现明确的产品']
  return [
    ...identity,
    `- 呈现方式：${product.presentation}`,
    `- 使用场景：${product.scenarios}`,
    `- 目标人群：${product.audience}`,
  ]
}

function scriptLines(script: VideoAnalysisResult['script'], refs: boolean): string[] {
  const techniques = script.hook.techniques.length > 0 ? script.hook.techniques.join('、') : '无'
  return [
    `- 主题：${script.theme}`,
    `- 开头钩子：${script.hook.description}（手法：${techniques}）`,
    '- 叙事结构：',
    ...script.structure.map(segment => {
      const code = segmentTimecode(segment)
      return `  - ${refs ? `[T${code}]` : code} ${segment.purpose}：${segment.description}`
    }),
    `- 口播与文案：${script.copywriting}`,
    `- 行动引导：${script.callToAction ?? '无'}`,
  ]
}

function cameraWorkLines(cameraWork: VideoAnalysisResult['cameraWork']): string[] {
  if (!cameraWork) return ['- 无（早期分析没有运镜维度，逐镜头运镜见分镜）']
  return [
    `- 整体：${cameraWork.summary}`,
    `- 拍摄方式：${cameraWork.shooting}`,
    '- 运镜手法：',
    ...(cameraWork.techniques.length > 0
      ? cameraWork.techniques.map(item => `  - ${item.name}：${item.usage}`)
      : ['  - 无']),
  ]
}

function storyboardLines(storyboard: VideoAnalysisResult['storyboard'], refs: boolean): string[] {
  return [
    '| 时间 | 景别 | 运镜 | 画面 | 字幕/口播 | 转场 |',
    '| --- | --- | --- | --- | --- | --- |',
    ...storyboard.shots.map(shot => {
      const code = segmentTimecode(shot)
      const cells = [refs ? `[T${code}]` : code, shot.shotSize, shot.camera, shot.visual]
      return `| ${[...cells, shot.caption, shot.transition].map(tableCell).join(' | ')} |`
    }),
    '',
    `- 画面风格：${storyboard.style}`,
    `- 声音（根据关键帧推断）：${storyboard.audio}`,
    `- 节奏：${storyboard.pacing}`,
  ]
}

function aspectSections(aspects: readonly VideoAnalysisAspectInsight[], heading: string): string[] {
  return sortAspectsByProminence(aspects).flatMap(insight => [
    `${heading} ${VIDEO_ANALYSIS_ASPECT_LABELS[insight.aspect]}（${ASPECT_PROMINENCE_LABELS[insight.prominence]}）`,
    insight.summary,
    ...numbered(insight.points, ''),
    '',
  ])
}

function resultSections(result: VideoAnalysisResult, options: SectionOptions): string[] {
  const { heading, refs } = options
  return [
    `${heading} 概述`,
    result.summary,
    '',
    ...(options.tags ? [`${heading} 内容标签`, result.tags.join('、'), ''] : []),
    `${heading} 剧本`,
    ...scriptLines(result.script, refs),
    '',
    `${heading} 运镜`,
    ...cameraWorkLines(result.cameraWork),
    '',
    `${heading} 产品`,
    ...productLines(result.product),
    '',
    `${heading} 分镜`,
    ...storyboardLines(result.storyboard, refs),
    '',
    ...aspectSections(result.aspects, heading),
    `${heading} 可复刻要点`,
    ...numbered(result.takeaways, '无'),
    '',
    `${heading} 风险与不建议照搬`,
    ...numbered(result.risks, '无'),
  ].filter((line, index, lines) => line !== '' || lines[index - 1] !== '')
}

function referenceLines(reference: VideoAnalysisReference): string[] {
  return [
    `- 版位：${SOCIAL_PLACEMENT_LABELS[reference.placement]}；账号：${reference.accountName || '未知'}；发布时间：${reference.publishedAt ?? '未知'}`,
    `- 互动数据：${describeReferenceMetrics(reference)}`,
    ...(reference.popularityReason
      ? [`- 采集时判断的走红原因：${reference.popularityReason}`]
      : []),
  ]
}

export function buildAnalysisReviewMaterial(input: AnalysisReviewMaterialInput): string {
  const frames = input.frameTimes.map(timeSec => formatClock(timeSec, { tenths: true })).join('、')
  return [
    '# 待审：参考视频分析结果',
    '',
    `分析由 Agent 查看 ${input.frameTimes.length} 张关键帧（时间点：${frames}）完成，没有听到声音，声音部分为推断；运镜与分镜由关键帧推断。`,
    '',
    '## 视频信息',
    `- 标题：${input.title}`,
    `- 来源链接：${input.sourceUrl ?? '无'}`,
    `- 时长：${describeDuration(input.durationSec)}；分辨率：${describeSize(input.width, input.height)}`,
    `- 用户关注点：${input.note ?? '无'}`,
    ...(input.reference ? ['', '## 平台数据', ...referenceLines(input.reference)] : []),
    '',
    '## 分析结果',
    ...resultSections(input.result, { heading: '###', refs: true, tags: true }),
    '',
    '## 校验要求',
    '- 按给定的评分维度逐项评分；重点检查时间码是否在视频时长之内、剧本与产品结论是否有关键帧依据、运镜判断与分镜镜头是否与关键帧相符、补充维度的突出程度是否恰当、声音部分是否标明为推断、内容标签是否贴切。',
    '- 问题的 ref 使用叙事段落或镜头的时间码（如 T0:03–0:08 或 T0:01.3–0:02.5）或栏目名（如“运镜”“可复刻要点 2”）；整体性问题 ref 填 null。',
  ].join('\n')
}

export function buildAnalysisKnowledgeContent(input: AnalysisDocumentInput): string {
  return [
    `# 视频分析：${input.title}`,
    '',
    `- 来源链接：${input.sourceUrl ?? '无（用户上传）'}`,
    `- 时长：${describeDuration(input.durationSec)}；分辨率：${describeSize(input.width, input.height)}`,
    ...(input.note ? [`- 分析关注点：${input.note}`] : []),
    ...(input.reference ? referenceLines(input.reference) : []),
    '',
    ...resultSections(input.result, { heading: '##', refs: false, tags: false }),
  ].join('\n')
}
