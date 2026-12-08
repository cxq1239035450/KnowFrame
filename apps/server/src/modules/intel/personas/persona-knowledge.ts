/**
 * @file 用户画像知识库正文
 * @description 纯函数：生成分版位用户画像入库候选的槽位键、标题与 Markdown 正文；槽位键 persona:<配置 id 或 general>:<版位>:<市场>:<语言或 any> 让同一配置 × 版位 × 市场 × 语言的各版本画像写入同一知识条目。正文开头注明这是 Agent 根据公开内容的评论与互动推断的结果，不是平台统计数据，随后列出概述、基本特征、兴趣、痛点、内容偏好、开场钩子、节奏偏好、沟通语气、置信度、依据与局限。
 */
import {
  type AudiencePersonaProfile,
  type OutputLanguage,
  PersonaConfidence,
  type PublishMarket,
  SOCIAL_PLACEMENT_LABELS,
  type SocialPlacement,
} from '@knowframe/shared'
import { describeLanguage, describeMarket } from '../social/social-collect-prompt'

/** 画像的归属：行业采集配置（通用为 null）× 版位 × 市场 × 语言（不限为 null） */
export interface PersonaSlot {
  topicId: string | null
  placement: SocialPlacement
  market: PublishMarket
  language: OutputLanguage | null
}

export const GENERAL_TOPIC_KEY = 'general'
export const ANY_LANGUAGE_KEY = 'any'

export function personaSlotKey(slot: PersonaSlot): string {
  return [
    'persona',
    slot.topicId ?? GENERAL_TOPIC_KEY,
    slot.placement,
    slot.market,
    slot.language ?? ANY_LANGUAGE_KEY,
  ].join(':')
}

export interface PersonaKnowledgeInput extends PersonaSlot {
  /** 通用画像为 null */
  topicName: string | null
  version: number
  videoCount: number
  profile: AudiencePersonaProfile
}

const CONFIDENCE_LABELS: Record<PersonaConfidence, string> = {
  [PersonaConfidence.LOW]: '低',
  [PersonaConfidence.MEDIUM]: '中',
  [PersonaConfidence.HIGH]: '高',
}

export function personaTitle(
  input: Omit<PersonaKnowledgeInput, 'videoCount' | 'profile' | 'topicId'>,
): string {
  const scope = [
    input.topicName ?? '通用',
    SOCIAL_PLACEMENT_LABELS[input.placement],
    describeMarket(input.market),
    ...(input.language ? [describeLanguage(input.language)] : []),
  ].join(' · ')
  return `${scope} 用户画像 v${input.version}`
}

const bullets = (items: string[]): string[] =>
  items.length > 0 ? items.map(item => `- ${item}`) : ['- 无法判断']

export function buildPersonaKnowledgeContent(input: PersonaKnowledgeInput): string {
  const { profile } = input
  const placement = SOCIAL_PLACEMENT_LABELS[input.placement]
  const industry = input.topicName ? `「${input.topicName}」行业` : '已采集行业'
  return [
    `> 说明：本画像由 Agent 根据${industry}在 ${placement} 版位（${describeMarket(input.market)}，语言${describeLanguage(input.language)}）的 ${input.videoCount} 条公开爆款内容的评论与互动推断，不是平台统计数据，结论仅供参考。`,
    '',
    `# ${personaTitle(input)}`,
    '',
    '## 概述',
    '',
    profile.summary,
    '',
    '## 基本特征',
    '',
    `- 年龄段：${profile.ageRange}`,
    `- 性别倾向：${profile.genderSkew}`,
    `- 地区：${profile.regions.length > 0 ? profile.regions.join('、') : '无法判断'}`,
    `- 语言：${profile.languages.length > 0 ? profile.languages.join('、') : '无法判断'}`,
    '',
    '## 兴趣',
    '',
    ...bullets(profile.interests),
    '',
    '## 痛点与顾虑',
    '',
    ...bullets(profile.painPoints),
    '',
    '## 内容偏好',
    '',
    ...bullets(profile.contentPreferences),
    '',
    '## 开场钩子',
    '',
    ...bullets(profile.hookPatterns),
    '',
    '## 节奏与形式偏好',
    '',
    ...bullets(profile.pacingPreferences),
    '',
    '## 沟通语气',
    '',
    profile.tone,
    '',
    '## 置信度',
    '',
    `${CONFIDENCE_LABELS[profile.confidence]}（${profile.confidence}）`,
    '',
    '## 依据',
    '',
    ...profile.evidence.map(item => `- ${item.note}：${item.url}`),
    '',
    '## 局限',
    '',
    ...(profile.caveats.length > 0 ? profile.caveats.map(item => `- ${item}`) : ['- 无']),
  ].join('\n')
}
