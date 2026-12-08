/**
 * @file 视频脚本校验材料
 * @description 纯函数：把生成任务的制作要求、用户素材、参考的行业版位画像 [P1]、爆款规律 [T1] 与知识库资料 [K1]…，以及当前脚本（标题、完整脚本、带编号的分段、提示词、发布文案、推荐 Hashtag、创作依据）整理为交给 bot 校验的 Markdown 材料；分段编号 [S1]… 与资料编号供评分表的问题定位使用。
 */
import {
  type Citation,
  findPublishMarket,
  type OutputLanguage,
  type PublishMarket,
  type PublishPlacement,
  type VideoAspectRatio,
  type VideoCreativeBasis,
  type VideoShot,
} from '@knowframe/shared'
import { knowledgeRef, PERSONA_REF, TREND_REF } from './script-knowledge'
import { buildRenderPlatformBrief, requireOutputLanguage } from './script-prompt'

export interface ScriptReviewMaterialInput {
  inputText: string | null
  hasImage: boolean
  imageDescription: string | null
  durationSec: number
  aspectRatio: VideoAspectRatio
  placement: PublishPlacement
  market: PublishMarket
  outputLanguage: OutputLanguage
  citations: readonly Citation[]
  personaCitation: Citation | null
  trendCitation: Citation | null
  title: string | null
  script: string
  shots: readonly VideoShot[]
  videoPrompt: string | null
  negativePrompt: string | null
  publishCopy: string | null
  hashtags: readonly string[]
  creativeBasis: VideoCreativeBasis | null
}

const formatSec = (value: number): string => `${Math.round(value * 10) / 10}`

const formatCitation = (ref: string, citation: Citation): string =>
  `- [${ref}] ${citation.title}（${citation.sourceUrl ?? '无来源链接'}；条目 ${citation.entryId} v${citation.version}）`

function intelCitations(input: ScriptReviewMaterialInput): string[] {
  return [
    input.personaCitation
      ? formatCitation(PERSONA_REF, input.personaCitation)
      : '- 行业版位画像：无（没有已审批的匹配画像）',
    input.trendCitation
      ? formatCitation(TREND_REF, input.trendCitation)
      : '- 爆款规律：无（没有已审批的匹配总结）',
  ]
}

function creativeBasisLines(basis: VideoCreativeBasis | null): string[] {
  if (!basis) return ['（无）']
  return [
    `- 开场钩子模式：${basis.hookPattern || '（空）'}`,
    `- 创作思路：${basis.rationale || '（空）'}`,
    `- 参考资料：${basis.refs.length > 0 ? basis.refs.join('、') : '无'}`,
  ]
}

export function buildScriptReviewMaterial(input: ScriptReviewMaterialInput): string {
  const platform = buildRenderPlatformBrief(input.placement)
  const language = requireOutputLanguage(input.outputLanguage)
  const market = findPublishMarket(input.market)?.label ?? input.market
  const citations =
    input.citations.length > 0
      ? input.citations.map((citation, index) => formatCitation(knowledgeRef(index), citation))
      : ['- 无（本次没有检索到可用的知识库资料）']
  const shots = input.shots.map(
    (shot, index) =>
      `- [S${index + 1}] ${formatSec(shot.startSec)}–${formatSec(shot.endSec)}s 画面：${shot.visual || '（空）'}／字幕：${shot.caption || '（空）'}`,
  )

  return [
    '# 待审：视频工作室生成的短视频脚本',
    '',
    '## 制作要求',
    `- 投放平台与位置：${platform.label}（${platform.officialSpec}）`,
    `- 目标市场：${market}`,
    `- 输出语言：${language.label}（${language.id}）`,
    `- 时长：${input.durationSec} 秒；画幅：${input.aspectRatio}`,
    '',
    '## 用户素材',
    input.inputText ? input.inputText : '（没有文案，只提供了参考图片）',
    ...(input.hasImage ? ['', `参考图片描述：${input.imageDescription || '（无）'}`] : []),
    '',
    '## 写脚本时参考的行业版位画像与爆款规律',
    ...intelCitations(input),
    '',
    '## 写脚本时引用的知识库资料',
    ...citations,
    '',
    '## 标题',
    input.title ?? '（无）',
    '',
    '## 完整脚本',
    input.script,
    '',
    '## 分段',
    ...shots,
    '',
    '## 视频提示词',
    input.videoPrompt ?? '（无）',
    '',
    '## 负面提示词',
    input.negativePrompt || '（无）',
    '',
    '## 发布文案',
    input.publishCopy || '（无）',
    '',
    '## 推荐 Hashtag',
    input.hashtags.length > 0 ? input.hashtags.join(' ') : '（无）',
    '',
    '## 创作依据',
    ...creativeBasisLines(input.creativeBasis),
    '',
    '## 校验要求',
    '- 按给定的评分维度逐项评分，并检查脚本与发布文案中的事实是否都能在用户素材或引用资料中找到依据。',
    '- 检查受众定位、开场钩子与节奏是否符合行业版位画像与爆款规律（有的话），Hashtag 是否与内容相关。',
    '- 问题的 ref 使用分段编号（如 S1）或资料编号（如 P1、T1、K1）；整体性问题 ref 填 null。',
  ].join('\n')
}
