/**
 * @file 企业画像 schema
 * @description 定义 Agent 阅读企业官网生成的企业画像（产品、行业场景、目标客户、卖点、匹配用的关键词与 Hashtag、想要与不想要的内容、依据页面）、画像的新建与人工编辑请求、由画像生成行业采集配置建议的纯函数，以及把画像整理成采集与分析提示词要点的纯函数（采集资讯、采集爆款视频、视频分析据此结合画像优化 Agent 结果）。
 */
import { z } from 'zod'
import {
  ENTERPRISE_KEYWORD_MAX_LENGTH,
  ENTERPRISE_MAX_HASHTAGS,
  ENTERPRISE_MAX_KEYWORDS,
  ENTERPRISE_MAX_PRODUCTS,
  ENTERPRISE_NAME_MAX_LENGTH,
  ENTERPRISE_NOTE_MAX_LENGTH,
  ENTERPRISE_WEBSITE_MAX_LENGTH,
} from '../constants/enterprise.constants'
import {
  ALL_SOCIAL_PLACEMENTS,
  INTEL_TOPIC_MAX_HASHTAGS,
  INTEL_TOPIC_MAX_KEYWORDS,
  INTEL_TOPIC_MAX_NAME_LENGTH,
  INTEL_MAX_KEYWORD_LENGTH,
} from '../constants/intel.constants'
import { EnterpriseProfileStatus } from '../enums/enterprise.enum'
import { PersonaConfidence } from '../enums/intel.enum'
import { PublishMarket } from '../enums/video-studio.enum'
import { PaginationQuerySchema } from './common.schema'
import {
  type CreateIntelTopicRequest,
  CreateIntelTopicRequestSchema,
  hashtagList,
} from './intel-social.schema'

const text = (max: number) => z.string().trim().min(1).max(max)
const textList = (maxItems: number, max: number) => z.array(text(max)).max(maxItems)

/** 企业的一个产品（或产品线） */
export const EnterpriseProductSchema = z.object({
  name: text(100),
  category: text(100),
  /** 用途、规格或特点，可为空 */
  description: z.string().trim().max(500),
})
export type EnterpriseProduct = z.infer<typeof EnterpriseProductSchema>

/** 画像依据的官网页面 */
export const EnterpriseEvidenceSchema = z.object({
  url: z.url(),
  note: text(300),
})
export type EnterpriseEvidence = z.infer<typeof EnterpriseEvidenceSchema>

/** 人工可编辑的画像内容 */
const editableProfileFields = {
  name: text(ENTERPRISE_NAME_MAX_LENGTH),
  summary: text(1000),
  /** 主营行业，如“工业阀门制造” */
  industry: text(100),
  products: z.array(EnterpriseProductSchema).min(1).max(ENTERPRISE_MAX_PRODUCTS),
  /** 应用场景与服务的行业 */
  applications: textList(20, 100),
  /** 目标客户（采购方、决策人） */
  targetCustomers: textList(10, 200),
  sellingPoints: textList(10, 200),
  /** 目标市场或地区 */
  markets: textList(10, 50),
  /** 判断内容是否相关的关键词（中英文均可） */
  keywords: z
    .array(text(ENTERPRISE_KEYWORD_MAX_LENGTH))
    .min(1)
    .max(ENTERPRISE_MAX_KEYWORDS)
    .transform(values => [...new Set(values)]),
  /** 企业想要借鉴的爆款内容类型 */
  wantedContent: textList(10, 200),
  /** 企业不想要的内容类型 */
  excludedContent: textList(10, 200),
}

/** 企业画像内容：Agent 阅读官网生成，人工可编辑；依据只能是企业官网的页面 */
export const EnterpriseProfileContentSchema = z.object({
  ...editableProfileFields,
  /** 规范化后的 Hashtag，形如 #valve */
  hashtags: z.array(z.string()).max(ENTERPRISE_MAX_HASHTAGS),
  confidence: z.enum(PersonaConfidence),
  evidence: z.array(EnterpriseEvidenceSchema).max(10),
})
export type EnterpriseProfileContent = z.infer<typeof EnterpriseProfileContentSchema>

export const EnterpriseProfileSchema = z.object({
  id: z.uuid(),
  website: z.url(),
  /** 生成时给 Agent 的补充说明 */
  note: z.string().nullable(),
  status: z.enum(EnterpriseProfileStatus),
  content: EnterpriseProfileContentSchema.nullable(),
  error: z.string().nullable(),
  engine: z.string().nullable(),
  /** 内容版本：每次生成或编辑加 1 */
  revision: z.number().int().min(0),
  /** 当前内容经过人工编辑 */
  edited: z.boolean(),
  /** 最近一次提交入库审批的候选 id 与对应的内容版本 */
  candidateId: z.uuid().nullable(),
  candidateRevision: z.number().int().min(1).nullable(),
  /** 由画像创建的行业采集配置 */
  topicId: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type EnterpriseProfile = z.infer<typeof EnterpriseProfileSchema>

export const EnterpriseProfileListQuerySchema = PaginationQuerySchema
export type EnterpriseProfileListQuery = z.infer<typeof EnterpriseProfileListQuerySchema>

/** 新建企业画像：Agent 阅读官网生成；同一官网（按域名）只保留一个画像 */
export const CreateEnterpriseProfileRequestSchema = z.object({
  website: z.url({ protocol: /^https?$/ }).max(ENTERPRISE_WEBSITE_MAX_LENGTH),
  note: z.string().trim().max(ENTERPRISE_NOTE_MAX_LENGTH).nullable().default(null),
})
export type CreateEnterpriseProfileRequest = z.infer<typeof CreateEnterpriseProfileRequestSchema>

/** 人工编辑画像：整体替换可编辑的内容，置信度与依据保留生成时的结果 */
export const UpdateEnterpriseProfileRequestSchema = z.object({
  ...editableProfileFields,
  hashtags: hashtagList(ENTERPRISE_MAX_HASHTAGS).default([]),
})
export type UpdateEnterpriseProfileRequest = z.infer<typeof UpdateEnterpriseProfileRequestSchema>

/** 重新生成画像，可更新补充说明；不传时沿用原来的说明 */
export const RegenerateEnterpriseProfileRequestSchema = z.object({
  note: z.string().trim().max(ENTERPRISE_NOTE_MAX_LENGTH).nullable().optional(),
})
export type RegenerateEnterpriseProfileRequest = z.infer<
  typeof RegenerateEnterpriseProfileRequestSchema
>

/** 把关键词截成行业采集配置允许的长度与数量，去掉截断后重复的 */
function topicKeywords(keywords: readonly string[]): string[] {
  const unique = new Set<string>()
  for (const keyword of keywords) {
    const clipped = Array.from(keyword.trim()).slice(0, INTEL_MAX_KEYWORD_LENGTH).join('').trim()
    if (clipped) unique.add(clipped)
  }
  return [...unique].slice(0, INTEL_TOPIC_MAX_KEYWORDS)
}

/** 由企业画像生成行业采集配置建议：关键词与 Hashtag 取画像中排在前面的，采集全部版位、不限市场与语言，由用户确认后创建 */
export function buildEnterpriseTopicSuggestion(
  content: Pick<EnterpriseProfileContent, 'name' | 'keywords' | 'hashtags'>,
): CreateIntelTopicRequest {
  const name = Array.from(`${content.name} 行业`).slice(0, INTEL_TOPIC_MAX_NAME_LENGTH).join('')
  return CreateIntelTopicRequestSchema.parse({
    name,
    keywords: topicKeywords(content.keywords),
    hashtags: content.hashtags.slice(0, INTEL_TOPIC_MAX_HASHTAGS),
    placements: [...ALL_SOCIAL_PLACEMENTS],
    market: PublishMarket.GLOBAL,
    language: null,
  })
}

const digestList = (values: readonly string[], maxItems: number): string =>
  values.slice(0, maxItems).join('；')

/** 把企业画像整理成注入采集与分析提示词的要点文本，供各业务模块的提示词在此基础上补充自己的要求 */
export function buildEnterpriseProfileDigest(
  content: Pick<
    EnterpriseProfileContent,
    | 'name'
    | 'industry'
    | 'summary'
    | 'products'
    | 'applications'
    | 'targetCustomers'
    | 'sellingPoints'
    | 'keywords'
    | 'hashtags'
    | 'wantedContent'
    | 'excludedContent'
  >,
): string {
  const products = content.products
    .slice(0, 10)
    .map(product =>
      product.description
        ? `${product.name}（${product.category}）：${product.description}`
        : `${product.name}（${product.category}）`,
    )
    .join('；')
  return [
    `企业：${content.name}（${content.industry}）`,
    `简介：${content.summary}`,
    `产品：${products}`,
    `应用场景：${digestList(content.applications, 10)}`,
    `目标客户：${digestList(content.targetCustomers, 6)}`,
    `卖点：${digestList(content.sellingPoints, 6)}`,
    `关键词：${content.keywords.join('、')}`,
    `Hashtag：${content.hashtags.join(' ')}`,
    `想要的内容：${digestList(content.wantedContent, 6)}`,
    `不想要的内容：${digestList(content.excludedContent, 6)}`,
  ].join('\n')
}
