/**
 * @file 爆款内容校验材料
 * @description 纯函数：把一个爆款内容采集批次（关联的行业采集配置、关键词、Hashtag、版位、市场、语言、引擎与本批次的内容）组织为交给 bot 校验的 Markdown 材料；每条内容带序号 [n]，列出版位、链接、数据依据（页面核对或搜索摘录）、账号、发布时间、时长、开场钩子、内容标签、Hashtag、互动数据（拿不到时写“未提供”）、评论样本与爆款原因，并列出没有采集到内容的版位。
 */
import {
  type OutputLanguage,
  type PublishMarket,
  SOCIAL_PLACEMENT_LABELS,
  type SocialPlacement,
  type SocialVideoSource,
} from '@knowframe/shared'
import { describeLanguage, describeMarket } from '../social/social-collect-prompt'
import { SOCIAL_VIDEO_SOURCE_LABELS } from '../social/social-labels'

export interface SocialReviewCollection {
  keywords: string[]
  hashtags: string[]
  placements: SocialPlacement[]
  market: PublishMarket
  language: OutputLanguage | null
  engine: string | null
}

export interface SocialReviewVideo {
  placement: SocialPlacement
  url: string
  accountName: string
  accountUrl: string | null
  title: string
  publishedAt: Date | null
  durationSec: number | null
  hookSummary: string
  hashtags: string[]
  contentTags: string[]
  views: number | null
  likes: number | null
  comments: number | null
  shares: number | null
  sampleComments: string[]
  popularityReason: string
  dataSource: SocialVideoSource
}

const metric = (value: number | null): string => (value === null ? '未提供' : String(value))

const list = (values: string[]): string => (values.length > 0 ? values.join('、') : '无')

export function describeMetrics(video: SocialReviewVideo): string {
  return [
    `播放 ${metric(video.views)}`,
    `点赞 ${metric(video.likes)}`,
    `评论 ${metric(video.comments)}`,
    `分享 ${metric(video.shares)}`,
  ].join('，')
}

export function buildSocialReviewMaterial(
  collection: SocialReviewCollection,
  videos: SocialReviewVideo[],
  topicName: string | null,
): string {
  const covered = new Set(videos.map(video => video.placement))
  const missing = collection.placements.filter(placement => !covered.has(placement))
  const labels = (placements: SocialPlacement[]): string =>
    placements.length > 0 ? placements.map(p => SOCIAL_PLACEMENT_LABELS[p]).join('、') : '无'
  const header = [
    '# 爆款内容采集批次',
    '',
    '请校验这一批社媒爆款内容采集结果的质量。内容按序号列出，问题定位请使用内容序号（如 [1]）。',
    '互动数据为“未提供”表示页面上拿不到，按要求留空，不算缺陷；但明显编造或与页面不符的数据必须指出。',
    '数据依据为“搜索摘录”表示 Agent 没能打开内容页面，只依据搜索结果中的链接与摘录填写，这本身不算缺陷，但数据应比页面核对的更谨慎。',
    '内容标签由 Agent 归纳，请检查是否与内容相符、是否空泛或重复。',
    '',
    `- 行业采集配置：${topicName ?? '未关联'}`,
    `- 关键词：${list(collection.keywords)}`,
    `- Hashtag：${list(collection.hashtags)}`,
    `- 目标市场：${describeMarket(collection.market)}`,
    `- 内容语言：${describeLanguage(collection.language)}`,
    `- 版位：${labels(collection.placements)}`,
    `- 没有采集到内容的版位：${labels(missing)}`,
    `- 采集引擎：${collection.engine ?? '未知'}`,
    `- 内容数：${videos.length}`,
  ]
  const sections = videos.flatMap((video, index) => [
    '',
    `## [${index + 1}] ${video.title}`,
    '',
    `- 版位：${SOCIAL_PLACEMENT_LABELS[video.placement]}`,
    `- 链接：${video.url}`,
    `- 数据依据：${SOCIAL_VIDEO_SOURCE_LABELS[video.dataSource]}`,
    `- 账号：${video.accountName || '未知'}${video.accountUrl ? ` ${video.accountUrl}` : ''}`,
    `- 发布时间：${video.publishedAt?.toISOString() ?? '未知'}`,
    `- 时长：${video.durationSec === null ? '未知或图文' : `${video.durationSec} 秒`}`,
    `- 开场钩子：${video.hookSummary || '未说明'}`,
    `- 内容标签：${list(video.contentTags)}`,
    `- Hashtag：${list(video.hashtags)}`,
    `- 互动数据：${describeMetrics(video)}`,
    `- 爆款原因：${video.popularityReason || '未说明'}`,
    ...(video.sampleComments.length > 0
      ? ['- 评论样本：', ...video.sampleComments.map(comment => `  - ${comment}`)]
      : ['- 评论样本：无']),
  ])
  return [...header, ...sections].join('\n')
}
