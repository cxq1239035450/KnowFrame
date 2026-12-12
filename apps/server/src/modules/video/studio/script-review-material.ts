/**
 * @file 视频脚本校验材料
 * @description 组织素材描述、视觉核验结果、脚本与分镜等审核依据，引导 Bot 定位素材、剧本和运镜缺口，给出可操作的补充意见。
 */
import {
  type Citation,
  findPublishMarket,
  type OutputLanguage,
  type PublishMarket,
  type PublishPlacement,
  type VideoAspectRatio,
  type VideoCreativeBasis,
  VideoClipGuideMode,
  VideoClipSplitMode,
  type VideoShot,
  type VideoTradeOptions,
} from '@knowframe/shared'
import { knowledgeRef, PERSONA_REF, TREND_REF } from './script-knowledge'
import { buildRenderPlatformBrief, requireOutputLanguage } from './script-prompt'
import {
  LIVE_FOOTAGE_MARK,
  MISSING_MARK,
  requireInquiryCta,
  requireTradePreset,
} from './script-trade-prompt'

export interface ScriptReviewMaterialInput {
  assetEvidence?: string
  guideMode?: VideoClipGuideMode
  splitMode?: VideoClipSplitMode
  clipAudio?: boolean
  inputText: string | null
  hasImage: boolean
  imageDescription: string | null
  durationSec: number
  aspectRatio: VideoAspectRatio
  placement: PublishPlacement
  market: PublishMarket
  outputLanguage: OutputLanguage
  contentStyle?: string | null
  visualStyle?: string | null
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
  /** 成片是否烧录字幕；未提供视为开启 */
  captionsEnabled?: boolean
  /** 外贸预设配置；自由创作为空 */
  trade?: VideoTradeOptions | null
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

/** 外贸预设任务的校验依据：预设结构、询盘动作、核心信息与实拍证据要求 */
function tradeLines(trade: VideoTradeOptions | null | undefined): string[] {
  if (!trade) return []
  const preset = requireTradePreset(trade.presetId)
  const cta = requireInquiryCta(trade.ctaId)
  return [
    '',
    '## 外贸预设',
    `- 预设：${preset.label}（${preset.purpose}）`,
    `- 固定内容结构：${preset.structure.join(' → ')}`,
    `- 询盘动作：${cta.label}（英文：${cta.en}；中文：${cta.zh}）`,
    `- 本条核心信息：${trade.coreMessage ?? '未指定（由脚本从素材或企业画像中提炼一个）'}`,
    `- 目标采购商：${trade.targetBuyer ?? '未指定（由企业画像的目标客户推断）'}`,
    ...(preset.requiresLiveEvidence
      ? [
          `- 需要真实实拍证据：工厂、检测、出货、案例画面不能由 AI 画面冒充，对应分段应标注“${LIVE_FOOTAGE_MARK}”`,
        ]
      : []),
  ]
}

function tradeChecks(trade: VideoTradeOptions | null | undefined): string[] {
  if (!trade) return []
  return [
    '- 检查分段是否按外贸预设的固定内容结构顺序展开，最后一个分段字幕与发布文案结尾是否表达了指定的询盘动作且只有这一个询盘动作，整条视频是否只传达一个核心信息。',
    `- 检查产能、交期、认证、寿命、检测结果、客户、出口市场等事实是否有依据；缺失的内容应写成“${MISSING_MARK}…]”而不是编造，出现“${MISSING_MARK}”占位时在问题中提示需要补充的素材。`,
  ]
}

export function buildScriptReviewMaterial(input: ScriptReviewMaterialInput): string {
  const platform = buildRenderPlatformBrief(input.placement)
  const language = requireOutputLanguage(input.outputLanguage)
  const market = findPublishMarket(input.market)?.label ?? input.market
  const captionsOff = input.captionsEnabled === false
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
    `- 内容风格：${input.contentStyle || '未指定'}；画面风格：${input.visualStyle || '未指定'}`,
    ...(captionsOff ? ['- 字幕：成片不烧录字幕，分段字幕只供审核参考'] : []),
    ...tradeLines(input.trade),
    '',
    '## 用户素材',
    input.inputText ? input.inputText : '（没有文案，只提供了参考图片）',
    ...(input.hasImage ? ['', `参考图片描述：${input.imageDescription || '（无）'}`] : []),
    '',
    ...(input.assetEvidence
      ? [
          '## 生成前素材核查',
          input.assetEvidence,
          `生成方式：${input.splitMode === VideoClipSplitMode.SINGLE ? '整段一次生成' : '逐镜头生成'}；原生环境声：${input.clipAudio ? '开启' : '关闭'}。`,
          input.guideMode === VideoClipGuideMode.FIRST_FRAME
            ? '首帧优先：第一段只使用首帧图，后续段使用设定图和参考图。整段模式只有第一段。'
            : '参考图优先：首段可参考首帧，所有段使用设定图和参考图。设定图只用于核对主体外观。',
        ]
      : [
          '## 脚本初审',
          '仅根据原始素材描述和脚本列出拍摄需求。设定图和后续上传的图片将在生成前审核，暂不判断其实际画面。',
        ]),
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
  ].join('\n')
}

/** 审核要求必须独立于待审内容，避免 Bot 按防注入规则忽略补充建议的要求。 */
export function buildScriptReviewGuidance(
  input: Pick<ScriptReviewMaterialInput, 'trade' | 'captionsEnabled'>,
): string {
  return [
    '## 校验要求',
    '- 分别分析素材、剧本和运镜。逐段对照现有素材、镜头时长、提示词和负面限制，指出冲突。不得把 AI 设定图当作实拍证明。',
    '- 每个具体缺口单列为 issue，type 使用“素材”“剧本”或“运镜”，description 写明缺什么、影响哪一段、用户如何补充或改写。需要补拍时说明主体、角度和动作；能通过改稿解决时给出可执行的替换建议。无缺口时不要凑数。',
    '- 区分用户必须提供的事实或素材与可由脚本改写解决的问题。不得擅自补造证明、数据和客户案例。',
    '- summary 用简短中文概括优先要补充的内容或已满足的条件，最多 100 字。不要重复列出各项分数。',
    '- 按给定的评分维度逐项评分，并检查脚本与发布文案中的事实是否都能在用户素材或引用资料中找到依据。',
    '- 检查受众定位、开场钩子与节奏是否符合行业版位画像与爆款规律（有的话），Hashtag 是否与内容相关。',
    ...tradeChecks(input.trade),
    ...(input.captionsEnabled === false
      ? [
          '- 成片不烧录字幕：不要因字幕可读性、长度或位置扣分，重点检查每个分段的画面是否自明（主体、动作、结果清楚），关键信息是否不依赖屏幕文字。',
        ]
      : []),
    '- 问题的 ref 使用分段编号（如 S1）或资料编号（如 P1、T1、K1）；整体性问题 ref 填 null。',
  ].join('\n')
}
