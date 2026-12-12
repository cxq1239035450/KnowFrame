/**
 * @file 首页派发任务快捷模板
 * @description 首页对话可以派发的任务模板（情报采集、视频创作、知识入库三组），每条对应 Agent 的一个写操作工具并标明风险分级（与 shared 的 ASSISTANT_TOOL_TIERS 一致）：L1 在用户发出指令后直接执行，L2（如发起采集、渲染、发布、审批）只生成待确认单；欢迎页按常用模板和业务分组切换。模板中的【…】是待填写的参数，提供在模板中按顺序查找参数位置、判断是否还有待填参数的纯函数。
 */
import { AssistantToolTier } from '@knowframe/shared'

export type TaskShortcutGroup = 'intel' | 'video' | 'knowledge'
export type TaskShortcutTier = typeof AssistantToolTier.L1 | typeof AssistantToolTier.L2

export interface TaskShortcut {
  key: string
  group: TaskShortcutGroup
  label: string
  hint: string
  tier: TaskShortcutTier
  template: string
}

export const TASK_SHORTCUT_GROUPS: ReadonlyArray<{ key: TaskShortcutGroup; label: string }> = [
  { key: 'intel', label: '情报采集' },
  { key: 'video', label: '视频创作' },
  { key: 'knowledge', label: '知识入库' },
]

export const TASK_SHORTCUT_TIER_META: Record<TaskShortcutTier, { label: string; color: string }> = {
  [AssistantToolTier.L1]: { label: '直接执行', color: 'blue' },
  [AssistantToolTier.L2]: { label: '需确认', color: 'gold' },
}

export const TASK_SHORTCUTS: readonly TaskShortcut[] = [
  {
    key: 'collect-news',
    group: 'intel',
    label: '采集热点资讯',
    hint: '按关键词和市场筛选行业动态',
    tier: AssistantToolTier.L2,
    template: '发起一次热点资讯采集，关键词：【关键词，多个用逗号分隔】，市场：【全球】',
  },
  {
    key: 'collect-social',
    group: 'intel',
    label: '采集爆款内容',
    hint: '按关键词或标签查找热门视频',
    tier: AssistantToolTier.L2,
    template:
      '发起一次爆款内容采集，关键词或 Hashtag：【关键词或 #标签】，版位：【全部版位】，市场：【全球】',
  },
  {
    key: 'regenerate-persona',
    group: 'intel',
    label: '重新推断用户画像',
    hint: '按版位与行业配置重新推断',
    tier: AssistantToolTier.L1,
    template: '重新推断用户画像：版位【TikTok】，行业采集配置【配置名称，可留空】，市场【全球】',
  },
  {
    key: 'retry-intel-task',
    group: 'intel',
    label: '重跑校验或总结',
    hint: '重新校验采集结果或总结规律',
    tier: AssistantToolTier.L1,
    template: '重新执行采集批次【批次关键词或 id】的【bot 校验 / 爆款规律总结】',
  },
  {
    key: 'create-script',
    group: 'video',
    label: '写短视频脚本',
    hint: '结合画像和热点生成脚本',
    tier: AssistantToolTier.L1,
    template:
      '写一条短视频脚本：投放位置【TikTok】，市场【美国】，时长【30】秒，选题与卖点：【产品与核心卖点】',
  },
  {
    key: 'revise-script',
    group: 'video',
    label: '修改脚本',
    hint: '按修改意见重写已有脚本',
    tier: AssistantToolTier.L1,
    template: '修改视频生成任务【任务标题或 id】的脚本，修改意见：【修改意见】',
  },
  {
    key: 'render-video',
    group: 'video',
    label: '渲染成片',
    hint: '按当前脚本生成并合成视频',
    tier: AssistantToolTier.L2,
    template: '把视频生成任务【任务标题或 id】按当前脚本渲染成片',
  },
  {
    key: 'publish-video',
    group: 'video',
    label: '发布成片',
    hint: '选择投放位置和发布文案',
    tier: AssistantToolTier.L2,
    template: '把成片【成片标题或 id】发布到【TikTok】，发布文案：【留空则沿用生成的文案】',
  },
  {
    key: 'decide-candidates',
    group: 'knowledge',
    label: '审批入库候选',
    hint: '汇总双审一致的待审批内容',
    tier: AssistantToolTier.L2,
    template: '列出双审高分一致的待审批入库候选，为可以通过的生成审批待确认单',
  },
  {
    key: 'retry-assess',
    group: 'knowledge',
    label: '重新评估候选',
    hint: '重试未完成评估的入库候选',
    tier: AssistantToolTier.L1,
    template: '重新评估评估失败的入库候选：【候选标题或 id，留空为全部】',
  },
]

/** 欢迎页默认展示的常用模板，其余按分组浏览 */
export const FEATURED_SHORTCUT_KEYS: readonly string[] = [
  'collect-news',
  'collect-social',
  'create-script',
  'decide-candidates',
]

export function featuredShortcuts(): TaskShortcut[] {
  return FEATURED_SHORTCUT_KEYS.flatMap(key => TASK_SHORTCUTS.filter(item => item.key === key))
}

export interface TextRange {
  start: number
  end: number
}

/** 从 from 开始找下一个【…】参数，没有时返回 undefined */
export function nextPlaceholderRange(text: string, from = 0): TextRange | undefined {
  const start = text.indexOf('【', from)
  if (start < 0) return undefined
  const close = text.indexOf('】', start + 1)
  return close < 0 ? undefined : { start, end: close + 1 }
}

export function hasPlaceholder(text: string): boolean {
  return nextPlaceholderRange(text) !== undefined
}
