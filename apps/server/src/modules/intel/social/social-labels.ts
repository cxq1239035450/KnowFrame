/**
 * @file 爆款内容展示文字
 * @description 版位链接形态、版位的搜索站内限定与内容数据依据在提示词、校验材料与知识库正文中使用的中文说明；纯常量。版位的中文名称见 shared 的 SOCIAL_PLACEMENT_LABELS。
 */
import { SocialPlacement, SocialVideoSource } from '@knowframe/shared'

/** 与 shared 中 detectSocialPlacement 识别的链接形态一致 */
export const SOCIAL_PLACEMENT_URL_HINTS: Record<SocialPlacement, string> = {
  [SocialPlacement.YOUTUBE_SHORTS]: 'youtube.com/shorts/<id>',
  [SocialPlacement.YOUTUBE_VIDEO]: 'youtube.com/watch?v=<id> 或 youtu.be/<id>',
  [SocialPlacement.TIKTOK_FEED]: 'tiktok.com/@<账号>/video/<数字 id>',
  [SocialPlacement.INSTAGRAM_REELS]: 'instagram.com/reel/<code>',
  [SocialPlacement.INSTAGRAM_POST]: 'instagram.com/p/<code>',
  [SocialPlacement.FACEBOOK_REELS]: 'facebook.com/reel/<id>',
  [SocialPlacement.FACEBOOK_VIDEO]:
    'facebook.com/<主页>/videos/<id>、facebook.com/watch/?v=<id> 或 fb.watch/<code>',
}

/** 搜索引擎中把结果限定到该版位单条内容的站内限定写法 */
export const SOCIAL_PLACEMENT_SEARCH_SITES: Record<SocialPlacement, string> = {
  [SocialPlacement.YOUTUBE_SHORTS]: 'site:youtube.com shorts',
  [SocialPlacement.YOUTUBE_VIDEO]: 'site:youtube.com/watch',
  [SocialPlacement.TIKTOK_FEED]: 'site:tiktok.com',
  [SocialPlacement.INSTAGRAM_REELS]: 'site:instagram.com/reel',
  [SocialPlacement.INSTAGRAM_POST]: 'site:instagram.com/p',
  [SocialPlacement.FACEBOOK_REELS]: 'site:facebook.com/reel',
  [SocialPlacement.FACEBOOK_VIDEO]: 'site:facebook.com videos',
}

export const SOCIAL_VIDEO_SOURCE_LABELS: Record<SocialVideoSource, string> = {
  [SocialVideoSource.PAGE]: '页面核对',
  [SocialVideoSource.SEARCH]: '搜索摘录',
}
