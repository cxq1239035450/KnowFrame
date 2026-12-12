/**
 * @file 企业官网链接工具
 * @description 纯函数：把官网链接归一化为域名（小写、去掉 www.），用于“同一官网只保留一个画像”的唯一键；判断一个链接是否属于该官网（同域名或其子域名），用于过滤画像依据中的站外页面。
 */

export function websiteHostOf(url: string): string {
  return new URL(url).hostname.toLowerCase().replace(/^www\./, '')
}

export function isSameSite(url: string, host: string): boolean {
  if (!URL.canParse(url)) return false
  const parsed = new URL(url)
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
  const candidate = websiteHostOf(url)
  return candidate === host || candidate.endsWith(`.${host}`)
}
