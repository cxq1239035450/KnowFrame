/**
 * @file 企业画像过滤
 * @description 纯函数：判断一条规范化后的爆款内容是否明显偏离企业画像——标题、文案、Hashtag 或内容标签命中画像“不想要的内容”任一词条时视为偏离，结合画像采集时丢弃这类内容并记录命中的词条；只做确定性匹配，相关性的主要判断在提示词中交给 Agent。
 */
import type { NormalizedSocialVideo } from './social-normalize'

type ProfileFilterVideo = Pick<
  NormalizedSocialVideo,
  'title' | 'description' | 'hashtags' | 'contentTags'
>

/**
 * 命中“不想要的内容”时返回命中的词条，未命中返回 null；
 * 词条与内容都转小写后做包含匹配，Hashtag 去掉 # 后参与匹配
 */
export function matchExcludedContent(
  video: ProfileFilterVideo,
  excludedContent: readonly string[],
): string | null {
  const haystack = [
    video.title,
    video.description,
    ...video.contentTags,
    ...video.hashtags.map(tag => tag.replace(/^[#＃]+/, '')),
  ]
    .join('\n')
    .toLowerCase()
  for (const raw of excludedContent) {
    const term = raw.trim().toLowerCase()
    if (term && haystack.includes(term)) return raw.trim()
  }
  return null
}
