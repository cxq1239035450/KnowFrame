/**
 * @file 企业画像状态判断与请求构造
 * @description 判断画像是否在生成中（需要轮询）、画像页的下一步、入库审批页链接与当前版本是否已提交；新建画像表单（官网缺少协议时补 https://）、画像编辑表单与行业采集配置建议确认表单和请求体之间的转换，并给出中文校验提示；纯函数。
 */
import {
  type CreateEnterpriseProfileRequest,
  CreateEnterpriseProfileRequestSchema,
  type CreateIntelTopicRequest,
  CreateIntelTopicRequestSchema,
  type EnterpriseProfile,
  type EnterpriseProfileContent,
  EnterpriseProfileStatus,
  type UpdateEnterpriseProfileRequest,
  UpdateEnterpriseProfileRequestSchema,
} from '@knowframe/shared'
import type { z } from 'zod'

export type RequestResult<T> = { ok: true; value: T } | { ok: false; error: string }

export function isProfileGenerating(profile: Pick<EnterpriseProfile, 'status'>): boolean {
  return profile.status === EnterpriseProfileStatus.GENERATING
}

export function buildApprovalLink(candidateId: string): string {
  return `/knowledge-approvals?status=all&candidate=${candidateId}`
}

/**
 * 画像页的下一步：生成中等待、失败时重新生成；已完成时进入行业采集配置，
 * 由这份画像创建过配置时改为查看
 */
export type ProfileNextStep = 'wait' | 'regenerate' | 'create-topic' | 'view-topics'

export function profileNextStep(
  profile: Pick<EnterpriseProfile, 'status' | 'content' | 'topicId'>,
): ProfileNextStep {
  if (profile.status === EnterpriseProfileStatus.GENERATING) return 'wait'
  if (profile.status === EnterpriseProfileStatus.FAILED || !profile.content) return 'regenerate'
  return profile.topicId ? 'view-topics' : 'create-topic'
}

/** 当前内容版本已提交过入库审批 */
export function isCandidateCurrent(
  profile: Pick<EnterpriseProfile, 'candidateId' | 'candidateRevision' | 'revision'>,
): boolean {
  return profile.candidateId !== null && profile.candidateRevision === profile.revision
}

/** 画像名称：还没有内容时用官网域名 */
export function profileDisplayName(
  profile: Pick<EnterpriseProfile, 'content' | 'website'>,
): string {
  if (profile.content) return profile.content.name
  try {
    return new URL(profile.website).host
  } catch {
    return profile.website
  }
}

const PROFILE_STATUS_SUFFIX: Record<EnterpriseProfileStatus, string> = {
  [EnterpriseProfileStatus.GENERATING]: '（生成中）',
  [EnterpriseProfileStatus.COMPLETED]: '',
  [EnterpriseProfileStatus.FAILED]: '（生成失败）',
}

/** 下拉选项：名称与官网域名，生成中或失败时标注 */
export function profileOptionLabel(
  profile: Pick<EnterpriseProfile, 'content' | 'website' | 'status'>,
): string {
  const name = profileDisplayName(profile)
  let host = profile.website
  try {
    host = new URL(profile.website).host
  } catch {
    // 官网由 schema 校验过，解析失败时原样显示
  }
  const suffix = PROFILE_STATUS_SUFFIX[profile.status]
  return name === host ? `${name}${suffix}` : `${name} · ${host}${suffix}`
}

export interface CreateProfileFormValues {
  website: string
  note?: string
}

/** 用户常省略协议，按 https 补全 */
export function normalizeWebsite(input: string): string {
  const trimmed = input.trim()
  if (!trimmed) return ''
  return /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
}

export function buildCreateProfileRequest(
  values: CreateProfileFormValues,
): RequestResult<CreateEnterpriseProfileRequest> {
  const website = normalizeWebsite(values.website)
  if (!website) return { ok: false, error: '请填写企业官网' }
  const note = values.note?.trim()
  const parsed = CreateEnterpriseProfileRequestSchema.safeParse({ website, note: note || null })
  if (parsed.success) return { ok: true, value: parsed.data }
  const field = parsed.error.issues[0]?.path[0]
  return {
    ok: false,
    error: field === 'note' ? '补充说明过长' : '官网地址不合法，请填写 http(s) 开头的网址',
  }
}

export interface ProductFormValues {
  name?: string
  category?: string
  description?: string
}

export interface ProfileFormValues {
  name: string
  summary: string
  industry: string
  products: ProductFormValues[]
  applications: string[]
  targetCustomers: string[]
  sellingPoints: string[]
  markets: string[]
  keywords: string[]
  hashtags: string[]
  wantedContent: string[]
  excludedContent: string[]
}

export function toProfileFormValues(content: EnterpriseProfileContent): ProfileFormValues {
  return {
    name: content.name,
    summary: content.summary,
    industry: content.industry,
    products: content.products.map(product => ({ ...product })),
    applications: [...content.applications],
    targetCustomers: [...content.targetCustomers],
    sellingPoints: [...content.sellingPoints],
    markets: [...content.markets],
    keywords: [...content.keywords],
    hashtags: [...content.hashtags],
    wantedContent: [...content.wantedContent],
    excludedContent: [...content.excludedContent],
  }
}

const PROFILE_FIELD_LABELS: Record<string, string> = {
  name: '企业名称',
  summary: '简介',
  industry: '主营行业',
  products: '产品',
  applications: '应用场景',
  targetCustomers: '目标客户',
  sellingPoints: '卖点',
  markets: '目标市场',
  keywords: '关键词',
  hashtags: 'Hashtag',
  wantedContent: '想要的内容',
  excludedContent: '不想要的内容',
}

const PRODUCT_FIELD_LABELS: Record<string, string> = {
  name: '名称',
  category: '类别',
  description: '说明',
}

function describeProfileIssue(issue: z.core.$ZodIssue): string {
  if (issue.code === 'custom') return issue.message
  const [field, index, sub] = issue.path
  let label = PROFILE_FIELD_LABELS[String(field)] ?? '画像内容'
  if (field === 'products' && typeof index === 'number') {
    label = `第 ${index + 1} 个产品的${PRODUCT_FIELD_LABELS[String(sub)] ?? '内容'}`
  }
  if (issue.code === 'too_small') return `${label}不能为空`
  if (issue.code === 'too_big') return `${label}超出长度或数量上限`
  return `${label}不合法`
}

const cleanList = (values: readonly string[] | undefined): string[] =>
  (values ?? []).map(value => value.trim()).filter(Boolean)

export function buildUpdateProfileRequest(
  values: ProfileFormValues,
): RequestResult<UpdateEnterpriseProfileRequest> {
  const products = values.products
    .map(product => ({
      name: product.name?.trim() ?? '',
      category: product.category?.trim() ?? '',
      description: product.description?.trim() ?? '',
    }))
    .filter(product => product.name || product.category || product.description)
  if (products.length === 0) return { ok: false, error: '请至少填写一个产品' }
  if (cleanList(values.keywords).length === 0) return { ok: false, error: '请至少填写一个关键词' }
  const parsed = UpdateEnterpriseProfileRequestSchema.safeParse({
    name: values.name.trim(),
    summary: values.summary.trim(),
    industry: values.industry.trim(),
    products,
    applications: cleanList(values.applications),
    targetCustomers: cleanList(values.targetCustomers),
    sellingPoints: cleanList(values.sellingPoints),
    markets: cleanList(values.markets),
    keywords: cleanList(values.keywords),
    hashtags: cleanList(values.hashtags),
    wantedContent: cleanList(values.wantedContent),
    excludedContent: cleanList(values.excludedContent),
  })
  if (parsed.success) return { ok: true, value: parsed.data }
  const issue = parsed.error.issues[0]
  return { ok: false, error: issue ? describeProfileIssue(issue) : '画像内容不合法' }
}

export interface TopicFormValues {
  name: string
  keywords: string[]
  hashtags: string[]
}

export function toTopicFormValues(suggestion: CreateIntelTopicRequest): TopicFormValues {
  return {
    name: suggestion.name,
    keywords: [...suggestion.keywords],
    hashtags: [...suggestion.hashtags],
  }
}

/** 用户确认的名称、关键词与 Hashtag 覆盖建议，其余（版位、市场、语言等）沿用建议 */
export function buildTopicRequest(
  suggestion: CreateIntelTopicRequest,
  values: TopicFormValues,
): RequestResult<CreateIntelTopicRequest> {
  const name = values.name.trim()
  if (!name) return { ok: false, error: '请填写名称' }
  const parsed = CreateIntelTopicRequestSchema.safeParse({
    ...suggestion,
    name,
    keywords: cleanList(values.keywords),
    hashtags: cleanList(values.hashtags),
  })
  if (parsed.success) return { ok: true, value: parsed.data }
  const custom = parsed.error.issues.find(issue => issue.code === 'custom')
  return {
    ok: false,
    error: custom?.message ?? '行业采集配置不合法，请检查名称、关键词与 Hashtag 的长度和数量',
  }
}
