/**
 * @file 爆款内容拆解请求构造
 * @description 由一条爆款内容组织按链接分析的请求：带上内容 id、补充维度与平台数据（账号、互动数据、文案、钩子、走红原因与评论样本，作为“爆款因素”等维度的依据）；平台数据来自 Agent 采集，长度没有上限，按分析任务的 schema 截断。服务端自动拆解与前端手动发起共用；纯函数。
 */
import {
  SOCIAL_CONTENT_TAGS_MAX,
  SOCIAL_MAX_HASHTAGS,
  SOCIAL_VIDEO_MAX_SAMPLE_COMMENTS,
} from '../constants/intel.constants'
import { VIDEO_MAX_RENDER_META } from '../constants/video-studio.constants'
import type { VideoAnalysisAspect } from '../enums/video-analysis.enum'
import type { SocialVideo } from './intel-social.schema'
import {
  type CreateVideoAnalysisLinkRequest,
  CreateVideoAnalysisLinkRequestSchema,
  type VideoAnalysisReference,
} from './video-analysis.schema'

const clip = (value: string, max: number): string => Array.from(value).slice(0, max).join('')
const clipList = (values: readonly string[], maxItems: number, max: number): string[] =>
  values.slice(0, maxItems).map(value => clip(value, max))

export function toVideoAnalysisReference(video: SocialVideo): VideoAnalysisReference {
  return {
    platform: video.platform,
    placement: video.placement,
    accountName: clip(video.accountName, 200),
    publishedAt: video.publishedAt,
    views: video.metrics.views,
    likes: video.metrics.likes,
    comments: video.metrics.comments,
    shares: video.metrics.shares,
    hookSummary: clip(video.hookSummary, 2000),
    popularityReason: clip(video.popularityReason, 5000),
    description: clip(video.description, 5000),
    hashtags: clipList(video.hashtags, SOCIAL_MAX_HASHTAGS, 200),
    contentTags: clipList(video.contentTags, SOCIAL_CONTENT_TAGS_MAX, 100),
    sampleComments: clipList(video.sampleComments, SOCIAL_VIDEO_MAX_SAMPLE_COMMENTS, 2000),
  }
}

/** 链接等不合规时返回错误原因 */
export function buildSocialBreakdownRequest(
  video: SocialVideo,
  aspects: readonly VideoAnalysisAspect[],
): { request: CreateVideoAnalysisLinkRequest } | { error: string } {
  const parsed = CreateVideoAnalysisLinkRequestSchema.safeParse({
    url: video.url,
    title: clip(video.title.trim(), VIDEO_MAX_RENDER_META),
    aspects: [...aspects],
    socialVideoId: video.id,
    reference: toVideoAnalysisReference(video),
  })
  return parsed.success
    ? { request: parsed.data }
    : { error: parsed.error.issues.map(issue => issue.message).join('；') }
}
