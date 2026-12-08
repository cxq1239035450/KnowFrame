/**
 * @file 社媒视频链接归一化测试
 * @description 验证去掉跟踪参数、锚点与末尾斜杠并排序其余参数，拒绝非 http(s) 与带用户信息的链接，以及去重键忽略协议与 www. / m. 前缀、区分平台；YouTube watch / youtu.be 链接改写为 Shorts 链接。
 */
import { SocialPlatform } from '@knowframe/shared'
import { normalizeSocialUrl, socialUrlKey, toYoutubeShortsUrl } from '../social/social-url'

describe('normalizeSocialUrl', () => {
  it('去掉跟踪参数、锚点与末尾斜杠，其余参数排序，主机名小写', () => {
    expect(
      normalizeSocialUrl(
        ' https://WWW.YouTube.com/watch/?v=abc&utm_source=x&si=123&feature=share&a=1#t=10 ',
      ),
    ).toBe('https://www.youtube.com/watch?a=1&v=abc')
    expect(
      normalizeSocialUrl(
        'https://www.tiktok.com/@brand/video/1?share_item_id=1&sharer_language=en&tt_from=copy',
      ),
    ).toBe('https://www.tiktok.com/@brand/video/1')
    expect(normalizeSocialUrl('https://www.tiktok.com/@brand/video/1?is_from_webapp=1')).toBe(
      'https://www.tiktok.com/@brand/video/1',
    )
    expect(normalizeSocialUrl('https://www.tiktok.com/%40brand/video/1')).toBe(
      'https://www.tiktok.com/@brand/video/1',
    )
  })

  it('不是 http(s) 链接、带用户信息或无法解析时返回 null', () => {
    expect(normalizeSocialUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeSocialUrl('https://user:pass@tiktok.com/v/1')).toBeNull()
    expect(normalizeSocialUrl('not a url')).toBeNull()
  })
})

describe('toYoutubeShortsUrl', () => {
  it('watch 与 youtu.be 链接改写为 Shorts 链接，其他链接返回 null', () => {
    expect(toYoutubeShortsUrl('https://m.youtube.com/watch?v=abc_D-1&si=x')).toBe(
      'https://www.youtube.com/shorts/abc_D-1',
    )
    expect(toYoutubeShortsUrl('https://youtu.be/abc')).toBe('https://www.youtube.com/shorts/abc')
    expect(toYoutubeShortsUrl('https://www.youtube.com/@brand')).toBeNull()
    expect(toYoutubeShortsUrl('https://www.youtube.com/watch?v=a%20b')).toBeNull()
    expect(toYoutubeShortsUrl('https://evil.com/watch?v=abc')).toBeNull()
  })
})

describe('socialUrlKey', () => {
  it('同一视频的不同分享链接得到相同的键，不同平台不同', () => {
    const key = socialUrlKey(SocialPlatform.YOUTUBE, 'https://www.youtube.com/watch?v=abc')
    expect(socialUrlKey(SocialPlatform.YOUTUBE, 'http://m.youtube.com/watch?v=abc')).toBe(key)
    expect(socialUrlKey(SocialPlatform.YOUTUBE, 'https://youtube.com/watch?v=abc')).toBe(key)
    expect(socialUrlKey(SocialPlatform.TIKTOK, 'https://www.youtube.com/watch?v=abc')).not.toBe(key)
    expect(key).toMatch(/^[0-9a-f]{64}$/)
  })
})
