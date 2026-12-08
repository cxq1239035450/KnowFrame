/**
 * @file 用户画像状态判断、分组与请求构造
 * @description 判断画像是否仍在推断中（需要轮询）、入库审批页链接、列表字段的展示文字；画像分组（行业采集配置 × 版位 × 市场 × 语言）的提取、历史版本查询参数与精确匹配（服务端无法按“未关联配置 / 不限语言”筛选，需在前端过滤），以及把生成画像表单转换为请求体；纯函数。
 */
import {
  type AudiencePersona,
  type AudiencePersonaListQuery,
  AudiencePersonaStatus,
  type CreateAudiencePersonaRequest,
  CreateAudiencePersonaRequestSchema,
  type PublishMarket,
  type SocialPlacement,
} from '@knowframe/shared'
import { fromLanguageChoice, type LanguageChoice } from './social-labels'

export function isPersonaGenerating(persona: Pick<AudiencePersona, 'status'>): boolean {
  return persona.status === AudiencePersonaStatus.GENERATING
}

/** 列表中有画像仍在推断时需要轮询 */
export function hasGeneratingPersona(
  personas: readonly Pick<AudiencePersona, 'status'>[] | undefined,
): boolean {
  return personas?.some(isPersonaGenerating) ?? false
}

export function buildApprovalLink(candidateId: string): string {
  return `/knowledge-approvals?status=all&candidate=${candidateId}`
}

export function joinOrDash(values: readonly string[]): string {
  return values.length > 0 ? values.join('、') : '—'
}

/** 画像按这四个字段分版本保存 */
export type PersonaGroup = Pick<AudiencePersona, 'topicId' | 'placement' | 'market' | 'language'>

export function toPersonaGroup(persona: PersonaGroup): PersonaGroup {
  return {
    topicId: persona.topicId,
    placement: persona.placement,
    market: persona.market,
    language: persona.language,
  }
}

export function personaGroupKey(group: PersonaGroup): string {
  return [group.topicId ?? 'general', group.placement, group.market, group.language ?? 'any'].join(
    '-',
  )
}

/** 历史版本一次读取的上限，单个分组的版本数通常远少于这个数量 */
export const PERSONA_HISTORY_LIMIT = 100

export function toPersonaHistoryQuery(group: PersonaGroup): Partial<AudiencePersonaListQuery> {
  return {
    placement: group.placement,
    market: group.market,
    latest: false,
    page: 1,
    pageSize: PERSONA_HISTORY_LIMIT,
    ...(group.topicId ? { topicId: group.topicId } : {}),
    ...(group.language ? { language: group.language } : {}),
  }
}

export function matchesPersonaGroup(persona: PersonaGroup, group: PersonaGroup): boolean {
  return (
    persona.topicId === group.topicId &&
    persona.placement === group.placement &&
    persona.market === group.market &&
    persona.language === group.language
  )
}

export interface PersonaFormValues {
  topicId?: string
  placement?: SocialPlacement
  market: PublishMarket
  language: LanguageChoice
}

export type PersonaRequestResult =
  { ok: true; value: CreateAudiencePersonaRequest } | { ok: false; error: string }

export function buildPersonaRequest(values: PersonaFormValues): PersonaRequestResult {
  if (!values.placement) return { ok: false, error: '请选择版位' }
  const parsed = CreateAudiencePersonaRequestSchema.safeParse({
    topicId: values.topicId ?? null,
    placement: values.placement,
    market: values.market,
    language: fromLanguageChoice(values.language),
  })
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, error: '画像参数不合法' }
}
