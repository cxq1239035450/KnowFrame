/**
 * @file 视频脚本校验材料
 * @description 依据真实片段边界组织素材证据、时间线、衔接状态和分镜配图编号，并附上写脚本时使用的企业画像要点，引导 Bot 核查剧本、素材与运镜。审核要求单独给出评分标准、严重度定义与不应判为问题的制作约定（字幕后期烧录、模型图按段编号），以及与写脚本共用的交付前自查清单和写脚本时遵守的已审批审核经验 [L1]…（重犯时在问题描述中注明编号）。图片 ID 和文件名不进入审核文本。
 */
import {
  buildEnterpriseProfileDigest,
  type Citation,
  type EnterpriseProfileContent,
  findPublishMarket,
  type OutputLanguage,
  type PublishMarket,
  type PublishPlacement,
  type VideoAspectRatio,
  type VideoCreativeBasis,
  VideoClipGuideMode,
  VideoClipSplitMode,
  VideoContinuation,
  videoClipSegments,
  videoSegmentLabel,
  type VideoShot,
  type VideoReviewLessonRef,
  type VideoTradeOptions,
} from '@knowframe/shared'
import { describeShotResources, hasBoundResources, segmentImages } from '../clips/shot-resources'
import { continuityPrompt, segmentTimeRange } from '../clips/smart-segments'
import { formatReviewLessons, knowledgeRef, PERSONA_REF, TREND_REF } from './script-knowledge'
import { buildRenderPlatformBrief, requireOutputLanguage } from './script-prompt'
import { scriptSelfCheckLines } from './script-self-check'
import {
  LIVE_FOOTAGE_MARK,
  MISSING_MARK,
  requireInquiryCta,
  requireTradePreset,
} from './script-trade-prompt'

export interface ScriptReviewMaterialInput {
  assetEvidence?: string
  referenceIds?: readonly string[]
  hasFirstFrame?: boolean
  hasSheet?: boolean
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
  /** 写脚本时使用的企业画像；脚本可引用其中的企业信息 */
  enterpriseProfile?: EnterpriseProfileContent | null
  /** 写脚本时遵守的已审批审核经验，编号与写脚本提示词一致 */
  reviewLessons?: readonly VideoReviewLessonRef[]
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
    '- 检查分段是否按外贸预设的固定内容结构顺序展开，最后一个分段字幕与发布文案结尾是否表达了指定的询盘动作。',
    `- 检查产能、交期、认证、寿命、检测结果、客户、出口市场等事实是否有依据；缺失的内容应写成“${MISSING_MARK}…]”而不是编造，出现“${MISSING_MARK}”占位时在问题中提示需要补充的素材。`,
  ]
}

const SPLIT_MODE_LABELS: Record<VideoClipSplitMode, string> = {
  [VideoClipSplitMode.PER_SHOT]: '逐镜头生成',
  [VideoClipSplitMode.SINGLE]: '整段一次生成',
  [VideoClipSplitMode.SMART]: '智能分组生成，每组只提交一个连续片段',
}

function reviewTimeline(input: ScriptReviewMaterialInput, from: number, to: number): string[] {
  const mode = input.splitMode ?? VideoClipSplitMode.PER_SHOT
  const smart = mode === VideoClipSplitMode.SMART
  const hasResources = hasBoundResources(input.shots)
  return videoClipSegments(input.shots, mode).flatMap((segment, segmentIndex) => {
    const start = Math.max(segment.shotIndex, 0)
    const end =
      mode === VideoClipSplitMode.SINGLE ? input.shots.length : (segment.shotEndIndex ?? start) + 1
    const entryGuide =
      mode === VideoClipSplitMode.SINGLE ? undefined : input.shots[start]?.entryGuide
    const heading = smart
      ? [
          `### 第 ${segmentIndex + 1} 段 · ${videoSegmentLabel(segment)}${input.shots[start]?.startNewGroup ? '（手动另起一段）' : ''}`,
          continuityPrompt(input.shots, segment, input.videoPrompt),
        ]
      : []
    if (entryGuide)
      heading.push(
        entryGuide === VideoContinuation.TAIL
          ? '上段末帧作为本段唯一首帧'
          : entryGuide === VideoContinuation.CONTEXT
            ? '上段末帧追加到参考图末尾，允许切换机位'
            : '本段仅使用指定关键帧，参考图 ' +
              ((input.referenceIds?.indexOf(entryGuide) ?? -1) + 1),
      )
    if (end <= from || start >= to) return []
    const segmentShots = input.shots.slice(start, end)
    const segmentHasSheet =
      (input.hasSheet ?? true) && !segmentShots.every(shot => shot.omitProductSheet)
    const modelIds = segmentImages(segmentShots, input.referenceIds, hasResources)
    const lines = segmentShots.flatMap((shot, offset) => {
      if (start + offset < from || start + offset >= to) return []
      const localTime = smart ? `（段内 ${segmentTimeRange(shot, segment)}）` : ''
      const sheetNote = shot.omitProductSheet ? '（不含主产品设定图）' : ''
      return [
        `- [S${start + offset + 1}] ${formatSec(shot.startSec)}–${formatSec(shot.endSec)}s${localTime}${sheetNote} 画面：${shot.visual || '（空）'}／字幕：${shot.caption || '（空）'}`,
        describeShotResources(
          shot,
          segmentIndex,
          {
            referenceIds: input.referenceIds,
            modelIds,
            hasFirstFrame: !!input.hasFirstFrame,
            hasSheet: segmentHasSheet,
            guideMode: input.guideMode,
            entryGuide,
          },
          true,
        ),
      ].filter(Boolean)
    })
    return [...heading, ...lines]
  })
}

export function buildScriptReviewMaterial(
  input: ScriptReviewMaterialInput,
  from = 0,
  to = input.shots.length,
): string {
  const platform = buildRenderPlatformBrief(input.placement)
  const language = requireOutputLanguage(input.outputLanguage)
  const market = findPublishMarket(input.market)?.label ?? input.market
  const captionsOff = input.captionsEnabled === false
  const citations =
    input.citations.length > 0
      ? input.citations.map((citation, index) => formatCitation(knowledgeRef(index), citation))
      : ['- 无（本次没有检索到可用的知识库资料）']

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
          `生成方式：${SPLIT_MODE_LABELS[input.splitMode ?? VideoClipSplitMode.PER_SHOT]}；原生环境声：${input.clipAudio ? '开启' : '关闭'}。`,
          input.hasSheet === false
            ? '本片未绑定产品三视图设定图，各段按首帧图或参考图引导生成。'
            : input.shots.some(shot => shot.entryGuide)
              ? '未单独指定衔接的片段使用默认引导，指定关键帧或末帧起拍的片段仅使用单张首帧。'
              : input.guideMode === VideoClipGuideMode.FIRST_FRAME
                ? '首帧优先：第一段只使用首帧图，后续段使用设定图和参考图。整段模式只有第一段。'
                : '参考图优先：首段可参考首帧，各段使用设定图和本段的参考图。设定图只用于核对主体外观。',
        ]
      : []),
    '',
    ...(input.enterpriseProfile
      ? [
          '## 写脚本时使用的企业画像（由企业官网整理）',
          buildEnterpriseProfileDigest(input.enterpriseProfile),
          '',
        ]
      : []),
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
    ...reviewTimeline(input, from, to),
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
  input: Pick<ScriptReviewMaterialInput, 'trade' | 'captionsEnabled' | 'reviewLessons'>,
): string {
  const lessons = input.reviewLessons ?? []
  return [
    '## 校验要求',
    '- 这是生成前审核：画面由 AI 视频模型按参考图生成。分别分析素材、剧本和运镜，逐段对照现有素材、镜头时长、提示词和负面限制，指出冲突。',
    '- 事实来源包括用户素材、写脚本时使用的企业画像和引用的知识库资料。与其中任一来源一致的企业信息、产品、参数、认证和能力不算编造；三者都找不到依据或与依据冲突的才算编造。不得擅自补造证明、数据和客户案例。',
    '- 素材：场景、人物、道具使用 AI 参考图是正常的制作方式，不因此扣分或要求补拍。AI 设定图不能当作实拍证明，只有画面把 AI 内容呈现为真实检测读数、工厂实景、出货或客户现场时才提出。',
    '- 以下是本系统的制作约定，不是问题：字幕（开启时）由后期烧录，视频模型不生成文字，所以负面提示词排除 on-screen text、subtitles、captions 是正确设置；“模型图 N”是该段实际提交给视频模型的图片序号，各段单独编号，与图库的“参考图 N”不同。',
    '- 每个维度按以下标准打 0–10 的整数分：9–10 可以直接生成；7–8 只有小问题，按建议改稿即可；5–6 有会明显影响成片的问题；3–4 多处需要重写或补素材；0–2 无法生成。',
    '- 严重度：high 表示会导致成片事实错误、违规或无法生成；medium 表示明显影响理解、观感或转化；low 表示优化建议，包括“补拍会更好”的素材。',
    '- 每个具体缺口单列为 issue，type 使用“素材”“剧本”或“运镜”，description 写明缺什么、影响哪一段、用户如何补充或改写。需要补拍时说明主体、角度和动作；能通过改稿解决时给出可执行的替换建议。同一根因只列一条（例如同一处无依据的表述同时出现在字幕和发布文案中），按严重度从高到低排列，最多列 10 条，无缺口时不要凑数。',
    '- 区分用户必须提供的事实或素材与可由脚本改写解决的问题。',
    '- 写脚本时要求按以下自查清单交付，逐条核对是否违反；违反时按实际影响定严重度，不因清单本身提高严重度：',
    ...scriptSelfCheckLines(),
    ...(lessons.length
      ? [
          '- 写脚本时还要求遵守以下本企业过往审核经验（从反复出现的审核问题归纳、经人工审批），逐条核对是否重犯；重犯时按实际影响定严重度，在 description 开头注明经验编号（如“重犯 L1：”），ref 仍填出问题的分段：',
          ...formatReviewLessons(lessons).map(line => `  ${line}`),
        ]
      : []),
    '- summary 用简短中文概括优先要补充的内容或已满足的条件，最多 100 字。不要重复列出各项分数。',
    '- 检查受众定位、开场钩子与节奏是否符合行业版位画像与爆款规律（有的话），Hashtag 是否与内容相关。',
    ...tradeChecks(input.trade),
    ...(input.captionsEnabled === false
      ? [
          '- 成片不烧录字幕：不要因字幕可读性、长度或位置扣分，重点检查每个分段的画面是否自明（主体、动作、结果清楚），关键信息是否不依赖屏幕文字。',
        ]
      : []),
    '- 问题的 ref 使用分段编号（如 S1）或资料编号（如 P1、T1、K1）；整体性问题 ref 填 null。',
    '- 总分与结论由系统按维度分和问题严重度计算，score 与 verdict 照常填写即可。',
  ].join('\n')
}
