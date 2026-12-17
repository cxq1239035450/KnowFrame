/**
 * @file 页签状态
 * @description 顶部页签栏的纯函数：每个页面一个页签（保存该页面最后的地址，切回时恢复），首页页签固定在最前且不能关闭；超过上限时关闭最久没用的页签；支持关闭、关闭其他、关闭全部与刷新（版本号加一，页面重新挂载）；页签列表可序列化到 sessionStorage，读取时校验并丢弃未知页面。未改动的页签保持原对象，便于跳过缓存页面的重新渲染。
 */
import { z } from 'zod'
import { findPage, HOME_PATH } from './navigation'

/** 同时缓存的页面数上限（含首页） */
export const PAGE_TABS_MAX = 10

/** 同时在内存中保持 DOM 挂载的已激活页签上限（含当前激活页签） */
export const PAGE_CACHE_MAX_ALIVE = 6

/** 按当前激活态与 lastActiveAt 选出允许常驻 DOM 的页签路径集合（LRU 回收超出上限的后台实例） */
export function selectKeepAlivePaths(
  tabs: readonly PageTab[],
  activePath: string | undefined,
  activatedPaths: ReadonlySet<string>,
  maxAlive = PAGE_CACHE_MAX_ALIVE,
): Set<string> {
  const limit = Math.max(1, maxAlive)
  const keep = new Set<string>()
  if (activePath && tabs.some(tab => tab.path === activePath)) {
    keep.add(activePath)
  }
  const candidates = tabs
    .map((tab, index) => ({ tab, index }))
    .filter(({ tab }) => tab.path !== activePath && activatedPaths.has(tab.path))
    .sort((a, b) => b.tab.lastActiveAt - a.tab.lastActiveAt || b.index - a.index)

  for (const { tab } of candidates) {
    if (keep.size >= limit) break
    keep.add(tab.path)
  }
  return keep
}

export interface PageTab {
  /** 页面路径，页签的唯一标识 */
  path: string
  /** 该页面最后的地址（路径 + 查询参数） */
  url: string
  /** 刷新次数，变化时页面重新挂载 */
  version: number
  lastActiveAt: number
}

const homeTab = (): PageTab => ({ path: HOME_PATH, url: HOME_PATH, version: 0, lastActiveAt: 0 })

export function initialPageTabs(): PageTab[] {
  return [homeTab()]
}

function withHome(tabs: readonly PageTab[]): PageTab[] {
  const home = tabs.find(tab => tab.path === HOME_PATH) ?? homeTab()
  return [home, ...tabs.filter(tab => tab.path !== HOME_PATH)]
}

/** 打开或切换到 path 的页签并记下地址；超出上限时关闭最久没用的（不含首页和刚打开的） */
export function openPageTab(
  tabs: readonly PageTab[],
  path: string,
  url: string,
  now: number,
  max = PAGE_TABS_MAX,
): PageTab[] {
  const exists = tabs.some(tab => tab.path === path)
  let next = exists
    ? tabs.map(tab => (tab.path === path ? { ...tab, url, lastActiveAt: now } : tab))
    : [...tabs, { path, url, version: 0, lastActiveAt: now }]
  next = withHome(next)
  while (next.length > Math.max(max, 2)) {
    const evictable = next.filter(tab => tab.path !== HOME_PATH && tab.path !== path)
    const oldest = evictable.reduce<PageTab | undefined>(
      (min, tab) => (!min || tab.lastActiveAt < min.lastActiveAt ? tab : min),
      undefined,
    )
    if (!oldest) break
    next = next.filter(tab => tab !== oldest)
  }
  return next
}

export function closePageTab(tabs: readonly PageTab[], path: string): PageTab[] {
  return path === HOME_PATH ? [...tabs] : tabs.filter(tab => tab.path !== path)
}

export function closeOtherPageTabs(tabs: readonly PageTab[], keepPath: string): PageTab[] {
  return tabs.filter(tab => tab.path === HOME_PATH || tab.path === keepPath)
}

export function closeAllPageTabs(tabs: readonly PageTab[]): PageTab[] {
  return tabs.filter(tab => tab.path === HOME_PATH)
}

export function refreshPageTab(tabs: readonly PageTab[], path: string): PageTab[] {
  return tabs.map(tab => (tab.path === path ? { ...tab, version: tab.version + 1 } : tab))
}

/** 关闭 path 后应该切到的页签：优先右侧，其次左侧 */
export function tabAfterClose(tabs: readonly PageTab[], path: string): PageTab | undefined {
  const index = tabs.findIndex(tab => tab.path === path)
  if (index < 0) return undefined
  return tabs[index + 1] ?? tabs[index - 1]
}

const StoredTabsSchema = z.array(
  z.object({ path: z.string(), url: z.string(), lastActiveAt: z.number() }),
)

export function serializePageTabs(tabs: readonly PageTab[]): string {
  return JSON.stringify(tabs.map(({ path, url, lastActiveAt }) => ({ path, url, lastActiveAt })))
}

/** 读取 sessionStorage 中的页签；内容损坏时只保留首页，地址与页面不一致的页签丢弃 */
export function parseStoredPageTabs(raw: string | null): PageTab[] {
  if (!raw) return initialPageTabs()
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return initialPageTabs()
  }
  const parsed = StoredTabsSchema.safeParse(data)
  if (!parsed.success) return initialPageTabs()
  const seen = new Set<string>()
  const tabs = parsed.data.flatMap(tab => {
    const page = findPage(tab.path)
    const urlPage = findPage(tab.url.split('?')[0] ?? '')
    if (!page || urlPage?.path !== page.path || seen.has(page.path)) return []
    seen.add(page.path)
    return [{ path: page.path, url: tab.url, version: 0, lastActiveAt: tab.lastActiveAt }]
  })
  return withHome(tabs).slice(0, PAGE_TABS_MAX)
}
