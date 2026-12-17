/**
 * @file 视频脚本知识检索
 * @description 纯函数：根据生成任务的文案、修改意见与投放目标拼出知识库检索语句（没有文案时不检索），把检索命中项格式化为带编号的参考资料 [K1]…，把行业版位画像 [P1] 与爆款规律总结 [T1] 格式化为带匹配说明的参考段落，按字数预算挑选并编号已审批的过往审核经验 [L1]…（只作写稿约束，不是可引用的资料），并列出本次可引用的资料编号，供脚本提示词、草稿规范化与 bot 校验材料使用。检索本身由知识库模块完成，只覆盖已审批入库的内容。
 */
import {
  findOutputLanguage,
  findPublishMarket,
  findPublishPlacement,
  type KnowledgeSearchHit,
  type OutputLanguage,
  type PublishMarket,
  type PublishPlacement,
  VIDEO_REVIEW_LESSON_GROUP_LABELS,
  VIDEO_REVIEW_LESSON_PROMPT_MAX,
  type VideoReviewLessonRef,
} from '@knowframe/shared'

/** 与共享包中检索请求的 query 长度上限一致 */
export const KNOWLEDGE_QUERY_MAX_LENGTH = 1000

export interface KnowledgeQueryInput {
  inputText: string | null
  revisionNote?: string
  placement: PublishPlacement
  market: PublishMarket
}

/** 只有图片、没有文案时没有可检索的主题，返回 undefined */
export function buildKnowledgeQuery(input: KnowledgeQueryInput): string | undefined {
  const text = input.inputText?.trim()
  if (!text) return undefined
  const parts = [
    text,
    input.revisionNote?.trim(),
    findPublishPlacement(input.placement)?.label,
    findPublishMarket(input.market)?.label,
  ].filter((part): part is string => Boolean(part))
  return parts.join('\n').slice(0, KNOWLEDGE_QUERY_MAX_LENGTH).trim()
}

export const knowledgeRef = (index: number): string => `K${index + 1}`

/** 行业版位画像与爆款规律总结各只取一条，编号固定 */
export const PERSONA_REF = 'P1'
export const TREND_REF = 'T1'

/** 画像或爆款规律与投放目标的匹配程度，取值与知识库检索结果一致 */
export type IntelReferenceMatch = 'exact' | 'market' | 'placement'

/** 写脚本时参考的一条行业版位画像或爆款规律总结 */
export interface IntelReference {
  title: string
  content: string
  /** 所属行业；通用的为 null */
  topicName: string | null
  market: PublishMarket
  language: OutputLanguage | null
  matchLevel: IntelReferenceMatch
}

function matchNote(reference: IntelReference): string {
  const market = findPublishMarket(reference.market)?.label ?? reference.market
  const language = reference.language
    ? (findOutputLanguage(reference.language)?.label ?? reference.language)
    : '不限语言'
  if (reference.matchLevel === 'exact') return `与本次投放的版位、市场（${market}）、语言一致`
  if (reference.matchLevel === 'market')
    return `版位与市场（${market}）一致，语言为 ${language}，与本次输出语言不同`
  return `来自其他市场（${market}），只参考与版位相关的共性`
}

/** 第一行：[P1] 标题（行业；匹配说明），其后是正文 */
export function formatIntelReference(ref: string, reference: IntelReference): string[] {
  return [
    `[${ref}] ${reference.title}（行业：${reference.topicName ?? '通用'}；${matchNote(reference)}）`,
    reference.content.trim(),
  ]
}

/** 本次写脚本可以在创作依据中引用的资料编号，顺序为 P1、T1、K1… */
export function availableCreativeRefs(input: {
  hasPersona: boolean
  hasTrend: boolean
  knowledgeCount: number
}): string[] {
  return [
    ...(input.hasPersona ? [PERSONA_REF] : []),
    ...(input.hasTrend ? [TREND_REF] : []),
    ...Array.from({ length: input.knowledgeCount }, (_, index) => knowledgeRef(index)),
  ]
}

export const reviewLessonRef = (index: number): string => `L${index + 1}`

const reviewLessonLine = (lesson: VideoReviewLessonRef, index: number): string =>
  `[${reviewLessonRef(index)}] ${VIDEO_REVIEW_LESSON_GROUP_LABELS[lesson.group]}：${lesson.rule.replace(/\s+/g, ' ').trim()}`

/** 每条一行：[L1] 分组：规则；编号按传入顺序 */
export function formatReviewLessons(lessons: readonly VideoReviewLessonRef[]): string[] {
  return lessons.map(reviewLessonLine)
}

/**
 * 按顺序挑选放得进提示词的经验：最多 VIDEO_REVIEW_LESSON_PROMPT_MAX 条、各行合计不超过 maxChars；
 * 规则被截半会改变含义，所以放不下的整条舍弃，继续尝试后面更短的。返回值即写入任务的 [L1]… 顺序。
 */
export function selectReviewLessons(
  lessons: readonly VideoReviewLessonRef[],
  maxChars: number,
): VideoReviewLessonRef[] {
  const picked: VideoReviewLessonRef[] = []
  let used = 0
  for (const lesson of lessons) {
    if (picked.length >= VIDEO_REVIEW_LESSON_PROMPT_MAX) break
    const size = reviewLessonLine(lesson, picked.length).length + 1
    if (used + size > maxChars) continue
    picked.push(lesson)
    used += size
  }
  return picked
}

/** 每条一行：[K1] 标题（来源）：摘录 */
export function formatKnowledgeReferences(hits: readonly KnowledgeSearchHit[]): string[] {
  return hits.map((hit, index) => {
    const source = hit.citation.sourceUrl ?? `知识库条目 v${hit.version}`
    const excerpt = hit.excerpt.replace(/\s+/g, ' ').trim()
    return `[${knowledgeRef(index)}] ${hit.title}（${source}）：${excerpt}`
  })
}
