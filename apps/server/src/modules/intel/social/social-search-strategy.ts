/**
 * @file 爆款内容检索策略
 * @description 纯函数：按批次 id 确定性选出本批次的搜索角度并轮换关键词与 Hashtag 的顺序（不同批次从不同角度搜索，同一批次重试得到相同结果），从企业画像的产品、应用场景、关键词与 Hashtag 中整理扩充搜索词（去掉与批次检索词重复的）。不访问数据库，不决定是否启用某个策略。
 */
import type { EnterpriseProfileContent } from '@knowframe/shared'

/** 排除已采内容时最多告诉 Agent 的近期已采集链接数，控制提示词长度 */
export const SOCIAL_EXCLUDE_SEEN_MAX_URLS = 50

/** 每个批次使用的搜索角度数 */
export const SOCIAL_ANGLES_PER_BATCH = 3

/** 由企业画像扩充的搜索词上限 */
export const SOCIAL_PROFILE_MAX_TERMS = 12

/** 搜索角度：中文说明 + 常见的英文修饰词，供 Agent 与关键词组合成不同的搜索词 */
export const SOCIAL_SEARCH_ANGLES: readonly string[] = [
  '测评与开箱（review、unboxing、hands on）',
  '教程与使用技巧（how to、tutorial、tips）',
  '对比与选购（vs、comparison、best、buying guide）',
  '真实使用场景（in action、on site、day in the life）',
  '工厂与生产过程（factory、manufacturing、behind the scenes）',
  '问题与故障排查（problem、fix、troubleshooting、fail）',
  '客户案例与口碑（customer story、testimonial、case study）',
  '热门挑战与解压内容（trend、viral、challenge、satisfying）',
  '新品发布与行业展会（new、launch、expo、trade show）',
  '原理科普（explained、how it works、guide）',
]

/** FNV-1a 32 位哈希：只用于从批次 id 得到稳定的偏移量 */
function stableHash(seed: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash
}

/** 从 seed 对应的位置起连续取 count 个搜索角度（循环取） */
export function pickSearchAngles(seed: string, count = SOCIAL_ANGLES_PER_BATCH): string[] {
  const total = SOCIAL_SEARCH_ANGLES.length
  const start = stableHash(seed) % total
  return Array.from(
    { length: Math.min(count, total) },
    (_, index) => SOCIAL_SEARCH_ANGLES[(start + index) % total]!,
  )
}

/** 按 seed 轮换列表顺序，让不同批次优先搜索不同的关键词；不增删元素 */
export function rotateTerms<T>(terms: readonly T[], seed: string): T[] {
  if (terms.length < 2) return [...terms]
  const offset = stableHash(`${seed}-terms`) % terms.length
  return [...terms.slice(offset), ...terms.slice(0, offset)]
}

const termKey = (term: string): string =>
  term
    .trim()
    .replace(/^[#＃]/, '')
    .toLowerCase()

/** 由企业画像整理扩充搜索词：产品名、产品类别、应用场景、画像关键词、Hashtag 正文，忽略大小写去重并去掉批次已有的检索词 */
export function buildProfileSearchTerms(
  profile: Pick<EnterpriseProfileContent, 'products' | 'applications' | 'keywords' | 'hashtags'>,
  existingTerms: readonly string[],
  max = SOCIAL_PROFILE_MAX_TERMS,
): string[] {
  const seen = new Set(existingTerms.map(termKey))
  const candidates = [
    ...profile.products.map(product => product.name),
    ...profile.products.map(product => product.category),
    ...profile.applications,
    ...profile.keywords,
    ...profile.hashtags.map(tag => tag.replace(/^[#＃]/, '')),
  ]
  const terms: string[] = []
  for (const candidate of candidates) {
    const term = candidate.trim()
    const key = termKey(term)
    if (!key || seen.has(key)) continue
    seen.add(key)
    terms.push(term)
    if (terms.length >= max) break
  }
  return terms
}
