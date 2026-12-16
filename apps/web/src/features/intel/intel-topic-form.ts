/**
 * @file 行业采集配置表单转换与校验
 * @description 行业采集配置与编辑表单之间的转换（语言 null 对应“不限”）、把表单转换为新增 / 修改请求体并给出中文校验提示（至少一个关键词或 Hashtag、Hashtag 规范化、至少一个版位、定时设置完整；自动拆解的补充维度与检索策略可以一个都不选；仅手动时保留已填的执行时间等设置，改回定时可直接沿用），以及选中某个配置后预填手动采集表单的检索参数、补充维度与检索策略；纯函数。
 */
import {
  ALL_SOCIAL_PLACEMENTS,
  ALL_SOCIAL_SEARCH_STRATEGIES,
  ALL_VIDEO_ANALYSIS_ASPECTS,
  type CreateIntelTopicRequest,
  CreateIntelTopicRequestSchema,
  INTEL_TOPIC_DEFAULT_SCHEDULE_TIMES,
  INTEL_TOPIC_DEFAULT_SCHEDULE_WEEKDAYS,
  INTEL_TOPIC_MAX_HASHTAGS,
  INTEL_TOPIC_MAX_KEYWORDS,
  IntelScheduleFrequency,
  type IntelTopic,
  type OutputLanguage,
  PublishMarket,
  type SocialPlacement,
  type SocialSearchStrategy,
  topicScheduleError,
  type UpdateIntelTopicRequest,
  UpdateIntelTopicRequestSchema,
  type VideoAnalysisAspect,
} from '@knowframe/shared'
import type { z } from 'zod'
import { buildSearchTerms } from './search-terms'
import {
  ANY_LANGUAGE,
  fromLanguageChoice,
  type LanguageChoice,
  toLanguageChoice,
} from './social-labels'

export interface IntelTopicFormValues {
  name: string
  keywords: string[]
  hashtags: string[]
  placements: SocialPlacement[]
  market: PublishMarket
  language: LanguageChoice
  enabled: boolean
  /** 新采集到的爆款内容自动拆解时分析的补充维度 */
  analysisAspects: VideoAnalysisAspect[]
  /** 爆款内容采集默认使用的检索策略 */
  searchStrategies: SocialSearchStrategy[]
  scheduleFrequency: IntelScheduleFrequency
  /** 每天的执行时刻 HH:mm */
  scheduleTimes: string[]
  /** 每周执行日（ISO 星期，1 = 周一），只在每周频率下使用 */
  scheduleWeekdays: number[]
  collectNews: boolean
  collectSocial: boolean
}

export const EMPTY_INTEL_TOPIC_FORM: IntelTopicFormValues = {
  name: '',
  keywords: [],
  hashtags: [],
  placements: [...ALL_SOCIAL_PLACEMENTS],
  market: PublishMarket.GLOBAL,
  language: ANY_LANGUAGE,
  enabled: true,
  analysisAspects: [...ALL_VIDEO_ANALYSIS_ASPECTS],
  searchStrategies: [...ALL_SOCIAL_SEARCH_STRATEGIES],
  scheduleFrequency: IntelScheduleFrequency.DAILY,
  scheduleTimes: [...INTEL_TOPIC_DEFAULT_SCHEDULE_TIMES],
  scheduleWeekdays: [...INTEL_TOPIC_DEFAULT_SCHEDULE_WEEKDAYS],
  collectNews: true,
  collectSocial: true,
}

export function toIntelTopicFormValues(topic: IntelTopic): IntelTopicFormValues {
  return {
    name: topic.name,
    keywords: [...topic.keywords],
    hashtags: [...topic.hashtags],
    placements: [...topic.placements],
    market: topic.market,
    language: toLanguageChoice(topic.language),
    enabled: topic.enabled,
    analysisAspects: [...topic.analysisAspects],
    searchStrategies: [...topic.searchStrategies],
    scheduleFrequency: topic.scheduleFrequency,
    scheduleTimes: [...topic.scheduleTimes],
    scheduleWeekdays: [...topic.scheduleWeekdays],
    collectNews: topic.collectNews,
    collectSocial: topic.collectSocial,
  }
}

/** 选中行业采集配置后预填到手动采集表单的检索参数、补充维度与检索策略，用户仍可修改 */
export interface TopicSearchPrefill {
  keywords: string[]
  hashtags: string[]
  placements: SocialPlacement[]
  market: PublishMarket
  language: LanguageChoice
  analysisAspects: VideoAnalysisAspect[]
  searchStrategies: SocialSearchStrategy[]
}

export function toTopicSearchPrefill(topic: IntelTopic): TopicSearchPrefill {
  return {
    keywords: [...topic.keywords],
    hashtags: [...topic.hashtags],
    placements: [...topic.placements],
    market: topic.market,
    language: toLanguageChoice(topic.language),
    analysisAspects: [...topic.analysisAspects],
    searchStrategies: [...topic.searchStrategies],
  }
}

export type TopicRequestResult<T> = { ok: true; value: T } | { ok: false; error: string }

function firstIssueMessage(error: z.ZodError, fallback: string): string {
  return error.issues.find(issue => issue.code === 'custom')?.message ?? fallback
}

type NormalizedTopic = Omit<IntelTopicFormValues, 'language'> & { language: OutputLanguage | null }

/** 前端先校验并规范化，返回可直接交给 shared schema 的字段 */
function normalizeTopicForm(values: IntelTopicFormValues): TopicRequestResult<NormalizedTopic> {
  const name = values.name.trim()
  if (!name) return { ok: false, error: '请填写名称' }
  const terms = buildSearchTerms(values, {
    maxKeywords: INTEL_TOPIC_MAX_KEYWORDS,
    maxHashtags: INTEL_TOPIC_MAX_HASHTAGS,
  })
  if (!terms.ok) return terms
  const placements = ALL_SOCIAL_PLACEMENTS.filter(placement =>
    values.placements.includes(placement),
  )
  if (placements.length === 0) return { ok: false, error: '请至少选择一个版位' }
  const scheduleError = topicScheduleError(values)
  if (scheduleError) return { ok: false, error: scheduleError }
  return {
    ok: true,
    value: {
      name,
      keywords: terms.keywords,
      hashtags: terms.hashtags,
      placements,
      market: values.market,
      language: fromLanguageChoice(values.language),
      enabled: values.enabled,
      analysisAspects: ALL_VIDEO_ANALYSIS_ASPECTS.filter(aspect =>
        values.analysisAspects.includes(aspect),
      ),
      searchStrategies: ALL_SOCIAL_SEARCH_STRATEGIES.filter(strategy =>
        values.searchStrategies.includes(strategy),
      ),
      scheduleFrequency: values.scheduleFrequency,
      scheduleTimes: [...new Set(values.scheduleTimes)].sort(),
      scheduleWeekdays: [...new Set(values.scheduleWeekdays)].sort((a, b) => a - b),
      collectNews: values.collectNews,
      collectSocial: values.collectSocial,
    },
  }
}

const INVALID_TOPIC = '行业采集配置不合法，请检查名称、关键词、Hashtag 与版位'

export function buildCreateIntelTopicRequest(
  values: IntelTopicFormValues,
): TopicRequestResult<CreateIntelTopicRequest> {
  const normalized = normalizeTopicForm(values)
  if (!normalized.ok) return normalized
  const parsed = CreateIntelTopicRequestSchema.safeParse(normalized.value)
  return parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, error: firstIssueMessage(parsed.error, INVALID_TOPIC) }
}

/** 编辑时提交全部字段，服务端按传入字段覆盖 */
export function buildUpdateIntelTopicRequest(
  values: IntelTopicFormValues,
): TopicRequestResult<UpdateIntelTopicRequest> {
  const normalized = normalizeTopicForm(values)
  if (!normalized.ok) return normalized
  const parsed = UpdateIntelTopicRequestSchema.safeParse(normalized.value)
  return parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, error: firstIssueMessage(parsed.error, INVALID_TOPIC) }
}
