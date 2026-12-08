/**
 * @file 社媒视频链接归一化
 * @description 纯函数：把视频链接归一化（主机名小写，去掉锚点、utm_* 与常见分享跟踪参数、末尾斜杠，路径中编码的 %40 还原为 @，其余参数排序），并生成去重键 sha256(<平台>:<归一化链接>)；去重键另外忽略协议与 www. / m. 前缀，使同一视频的不同分享链接得到相同的键。另提供把 YouTube watch / youtu.be 链接改写为同一视频 Shorts 链接的函数。
 */
import type { SocialPlatform } from '@knowframe/shared'
import { sha256 } from '@utils/hash.util'

/** 各平台分享链接附带的跟踪参数，不影响打开的是哪条视频 */
const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'igshid',
  'igsh',
  'si',
  'feature',
  'is_from_webapp',
  'sender_device',
  'sender_web_id',
  'share_app_id',
  'share_link_id',
  'share_item_id',
  'sharer_language',
  'tt_from',
  'u_code',
  '_r',
  '_t',
  'mibextid',
  'rdid',
  'ref',
  'refsrc',
])

const isTracking = (key: string): boolean => {
  const lower = key.toLowerCase()
  return lower.startsWith('utm_') || TRACKING_PARAMS.has(lower)
}

/** 返回归一化后的链接；不是 http(s) 链接或带用户信息时返回 null */
export function normalizeSocialUrl(url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url.trim())
  } catch {
    return null
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  if (parsed.username || parsed.password) return null
  const params = [...parsed.searchParams.entries()]
    .filter(([key]) => !isTracking(key))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  const query = new URLSearchParams(params).toString()
  // 搜索引擎给出的 TikTok 等链接常把账号前的 @ 编码为 %40，不还原会和原链接被当成两条视频
  const path = parsed.pathname.replace(/%40/gi, '@').replace(/\/+$/, '')
  return `${parsed.protocol}//${parsed.host.toLowerCase()}${path}${query ? `?${query}` : ''}`
}

const YOUTUBE_VIDEO_ID = /^[A-Za-z0-9_-]+$/

/**
 * 把 youtube.com/watch?v=<id> 或 youtu.be/<id> 改写为 https://www.youtube.com/shorts/<id>；
 * 其他链接返回 null。同一视频的 watch 与 shorts 链接打开的是同一条内容。
 */
export function toYoutubeShortsUrl(url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url.trim())
  } catch {
    return null
  }
  const host = parsed.hostname.toLowerCase().replace(/^(?:www\.|m\.)/, '')
  let id: string | null = null
  if (host === 'youtu.be') id = parsed.pathname.replace(/^\/|\/$/g, '')
  else if (host === 'youtube.com' && /^\/watch\/?$/.test(parsed.pathname)) {
    id = parsed.searchParams.get('v')
  }
  return id && YOUTUBE_VIDEO_ID.test(id) ? `https://www.youtube.com/shorts/${id}` : null
}

/** 输入应为 normalizeSocialUrl 的结果 */
export function socialUrlKey(platform: SocialPlatform, normalizedUrl: string): string {
  const canonical = normalizedUrl
    .replace(/^http:/, 'https:')
    .replace(/^https:\/\/(?:www\.|m\.)/, 'https://')
  return sha256(`${platform}:${canonical}`)
}
