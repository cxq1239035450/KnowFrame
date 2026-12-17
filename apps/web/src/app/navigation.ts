/**
 * @file 应用导航配置
 * @description 按运营流程（采集准备 → 情报洞察 → 内容创作 → 审核与知识）组织菜单和可搜索的功能入口，解析情报及知识库子视图，保留页签参数；旧的工作室成片 / 发布地址改写到「成片与发布」页。
 */
import { type IntelTab, parseIntelTab } from '@/features/intel/hooks/useIntelParams'

export const HOME_PATH = '/'
export const INTEL_PATH = '/intel'
export const ENTERPRISE_PATH = '/enterprise'
export const VIDEO_ANALYSIS_PATH = '/video-analysis'
export const VIDEO_STUDIO_PATH = '/video-studio'
export const VIDEO_PRODUCTION_PATH = '/video-production'
export const VIDEO_CANVAS_PATH = '/video-canvas'
export const VIDEO_EDITING_PATH = '/video-editing'
export const VIDEO_PUBLISHING_PATH = '/video-publishing'
export const ASSET_LIBRARY_PATH = '/asset-library'
export const CHARACTER_LIBRARY_PATH = '/characters'
export const KNOWLEDGE_PATH = '/knowledge'
export const KNOWLEDGE_GRAPH_URL = `${KNOWLEDGE_PATH}?tab=graph`
export const APPROVALS_PATH = '/knowledge-approvals'
export const AGENT_CALLS_PATH = '/agent-calls'

const LEGACY_STUDIO_TABS: Readonly<Record<string, string>> = {
  videos: 'videos',
  rate: 'videos',
  summary: 'videos',
  publish: 'publish',
}

/**
 * 工作室旧的成片列表、评分与发布标签已拆到独立页面；返回新地址（保留其他参数），
 * 不需要改写时返回 undefined
 */
export function legacyRedirect(url: string): string | undefined {
  const [pathname = url, query = ''] = url.split('?')
  if (pathname.replace(/\/+$/, '') !== VIDEO_STUDIO_PATH) return undefined
  const params = new URLSearchParams(query)
  const tab = LEGACY_STUDIO_TABS[params.get('tab') ?? '']
  if (!tab) return undefined
  params.set('tab', tab)
  params.delete('render')
  params.delete('summaryRender')
  return `${VIDEO_PUBLISHING_PATH}?${params.toString()}`
}

export interface PageDefinition {
  path: string
  title: string
}

export const PAGES: readonly PageDefinition[] = [
  { path: HOME_PATH, title: '首页' },
  { path: INTEL_PATH, title: '情报中心' },
  { path: ENTERPRISE_PATH, title: '企业画像' },
  { path: VIDEO_ANALYSIS_PATH, title: '视频分析' },
  { path: VIDEO_STUDIO_PATH, title: '脚本创作' },
  { path: VIDEO_PRODUCTION_PATH, title: '视频生成' },
  { path: VIDEO_CANVAS_PATH, title: '生成工作台' },
  { path: VIDEO_EDITING_PATH, title: '视频剪辑' },
  { path: VIDEO_PUBLISHING_PATH, title: '成片与发布' },
  { path: ASSET_LIBRARY_PATH, title: '素材库' },
  { path: CHARACTER_LIBRARY_PATH, title: '角色库' },
  { path: KNOWLEDGE_PATH, title: '知识库' },
  { path: APPROVALS_PATH, title: '入库审批' },
  { path: AGENT_CALLS_PATH, title: 'Agent 调用记录' },
]

/** 全屏工作台：进入时隐藏侧栏、顶部栏与页签，页面自带退出入口 */
const IMMERSIVE_PATHS: readonly string[] = [VIDEO_CANVAS_PATH]

export function isImmersivePage(path: string | undefined): boolean {
  return path !== undefined && IMMERSIVE_PATHS.includes(path)
}

/** 去掉结尾的斜杠后精确匹配页面；未知路径返回 undefined */
export function findPage(pathname: string): PageDefinition | undefined {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') || HOME_PATH : pathname
  return PAGES.find(page => page.path === normalized)
}

export type NavIconName = 'home' | 'insight' | 'create' | 'review' | 'settings'

export interface NavNode {
  key: string
  label: string
  icon?: NavIconName
  children?: NavNode[]
}

export const INTEL_TAB_LABELS: Record<IntelTab, string> = {
  news: '热点资讯',
  videos: '爆款内容',
  personas: '用户画像',
  collections: '采集批次',
  topics: '行业采集配置',
}

export const tabNavKey = (path: string, tab: string): string => `${path}?tab=${tab}`

const intelLeaf = (tab: IntelTab): NavNode => ({
  key: tabNavKey(INTEL_PATH, tab),
  label: INTEL_TAB_LABELS[tab],
})

export const NAV_TREE: readonly NavNode[] = [
  { key: HOME_PATH, label: '首页', icon: 'home' },
  {
    key: 'group:prepare',
    label: '采集准备',
    icon: 'settings',
    children: [
      { key: ENTERPRISE_PATH, label: '企业画像' },
      intelLeaf('topics'),
      intelLeaf('collections'),
    ],
  },
  {
    key: 'group:insight',
    label: '情报洞察',
    icon: 'insight',
    children: [intelLeaf('news'), intelLeaf('videos'), intelLeaf('personas')],
  },
  {
    key: 'group:create',
    label: '内容创作',
    icon: 'create',
    children: [
      { key: VIDEO_ANALYSIS_PATH, label: '视频分析' },
      { key: VIDEO_STUDIO_PATH, label: '脚本创作' },
      { key: VIDEO_PRODUCTION_PATH, label: '视频生成' },
      { key: VIDEO_CANVAS_PATH, label: '生成工作台' },
      { key: VIDEO_EDITING_PATH, label: '视频剪辑' },
      { key: VIDEO_PUBLISHING_PATH, label: '成片与发布' },
      { key: ASSET_LIBRARY_PATH, label: '素材库' },
      { key: CHARACTER_LIBRARY_PATH, label: '角色库' },
    ],
  },
  {
    key: 'group:review',
    label: '审核与知识',
    icon: 'review',
    children: [
      { key: APPROVALS_PATH, label: '入库审批' },
      { key: KNOWLEDGE_PATH, label: '知识库' },
      { key: KNOWLEDGE_GRAPH_URL, label: '知识图谱' },
      { key: AGENT_CALLS_PATH, label: 'Agent 调用记录' },
    ],
  },
]

/** 所有分组 key，菜单默认全部展开 */
export const NAV_GROUP_KEYS: readonly string[] = NAV_TREE.filter(node => node.children).map(
  node => node.key,
)

/** 当前地址对应的菜单叶子；情报中心按 tab 参数（缺省或非法时取热点资讯）选中 */
export function navKeyFor(pathname: string, search: string): string | undefined {
  const page = findPage(pathname)
  if (!page) return undefined
  if (page.path === INTEL_PATH) {
    return tabNavKey(INTEL_PATH, parseIntelTab(new URLSearchParams(search).get('tab')))
  }
  if (page.path === KNOWLEDGE_PATH && new URLSearchParams(search).get('tab') === 'graph')
    return KNOWLEDGE_GRAPH_URL
  return page.path
}

/** 从根到 key 的节点路径，找不到时为空数组 */
export function navTrail(key: string, nodes: readonly NavNode[] = NAV_TREE): NavNode[] {
  for (const node of nodes) {
    if (node.key === key) return [node]
    const rest = node.children ? navTrail(key, node.children) : []
    if (rest.length > 0) return [node, ...rest]
  }
  return []
}

/** 选中 key 的所有上级分组，用于展开菜单 */
export function navAncestors(key: string): string[] {
  return navTrail(key)
    .slice(0, -1)
    .map(node => node.key)
}

/** 页签标题：情报中心显示当前子视图名称，其他页面显示页面标题；未知地址返回 undefined */
export function pageTabLabel(url: string): string | undefined {
  const [pathname = url, query = ''] = url.split('?')
  const key = navKeyFor(pathname, query ? `?${query}` : '')
  if (!key) return undefined
  return navTrail(key).at(-1)?.label ?? findPage(pathname)?.title
}

/**
 * 菜单叶子 → 跳转地址：同一页面切换子视图时保留该页面已有的其他参数（与页内切换一致）；
 * currentUrl 是该页面页签当前保存的地址
 */
export function navTarget(key: string, currentUrl: string | undefined): string {
  const [path = key, query = ''] = key.split('?')
  const tab = new URLSearchParams(query).get('tab')
  if (!tab && path !== KNOWLEDGE_PATH) return currentUrl ?? path
  const [, currentQuery = ''] = (currentUrl ?? path).split('?')
  const params = new URLSearchParams(currentQuery)
  if (tab) params.set('tab', tab)
  else params.delete('tab')
  return params.size ? `${path}?${params.toString()}` : path
}

export interface PageShortcut {
  key: string
  label: string
  group: string
}

const SHORTCUTS: PageShortcut[] = NAV_TREE.flatMap(root =>
  root.children
    ? root.children.map(({ key, label }) => ({ key, label, group: root.label }))
    : [{ key: root.key, label: root.label, group: '工作台' }],
)

export function findShortcuts(input: string): PageShortcut[] {
  const words = input.trim().toLowerCase().split(/\s+/)
  return SHORTCUTS.filter(({ key, label, group }) =>
    words.every(word => [group, label, key].join(' ').toLowerCase().includes(word)),
  )
}
