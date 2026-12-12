/**
 * @file 图谱显示偏好
 * @description 在本机按当前企业记忆外观、动效和力导向参数。兼容旧版设置，系统减少动态效果时保留用户的动效选择。
 */
import { workspaceStorageKey } from '@/lib/workspace'
import { KnowledgeEntryKind } from '@knowframe/shared'
import { z } from 'zod'
import { KIND_COLOR, type GraphNode } from './graph-model'

export const GRAPH_CONTROLS = {
  nodeSize: { label: '节点大小', min: 60, max: 180, initial: 100 },
  lineWidth: { label: '连线粗细', min: 40, max: 240, initial: 100 },
  labelSize: { label: '文字大小', min: 80, max: 140, initial: 100 },
  textFade: { label: '文字淡出阈值', min: 0, max: 200, initial: 100 },
  gravity: { label: '中心引力', min: 10, max: 250, initial: 100 },
  repulsion: { label: '节点斥力', min: 10, max: 250, initial: 100 },
  linkStrength: { label: '连线引力', min: 10, max: 250, initial: 100 },
  distance: { label: '连线长度', min: 35, max: 200, initial: 100 },
} as const
export type GraphControl = keyof typeof GRAPH_CONTROLS
function range(key: GraphControl): z.ZodNumber {
  const { min, max } = GRAPH_CONTROLS[key]
  return z.number().min(min).max(max)
}
const GraphPreferencesSchema = z.object({
  dark: z.boolean(),
  motion: z.boolean().default(true),
  ambient: z.boolean().default(false),
  labels: z.boolean(),
  arrows: z.boolean(),
  nodeSize: range('nodeSize'),
  lineWidth: range('lineWidth'),
  labelSize: range('labelSize'),
  textFade: range('textFade').default(GRAPH_CONTROLS.textFade.initial),
  gravity: range('gravity'),
  repulsion: range('repulsion'),
  linkStrength: range('linkStrength').default(GRAPH_CONTROLS.linkStrength.initial),
  distance: range('distance'),
  colors: z.record(z.enum(KnowledgeEntryKind), z.string().regex(/^#[\da-f]{6}$/i)),
})
export type GraphPreferences = z.infer<typeof GraphPreferencesSchema>
export const DEFAULT_PREFS: GraphPreferences = {
  dark: false,
  motion: true,
  ambient: false,
  labels: true,
  arrows: true,
  nodeSize: GRAPH_CONTROLS.nodeSize.initial,
  lineWidth: GRAPH_CONTROLS.lineWidth.initial,
  labelSize: GRAPH_CONTROLS.labelSize.initial,
  textFade: GRAPH_CONTROLS.textFade.initial,
  gravity: GRAPH_CONTROLS.gravity.initial,
  repulsion: GRAPH_CONTROLS.repulsion.initial,
  linkStrength: GRAPH_CONTROLS.linkStrength.initial,
  distance: GRAPH_CONTROLS.distance.initial,
  colors: {
    ...KIND_COLOR,
    analysis: '#8963cc',
    persona: '#229d93',
    trend: '#d36682',
    source: '#5086d4',
  },
}
export function nodeColor(node: GraphNode, prefs: GraphPreferences): string {
  if (node.entry) return prefs.colors[node.entry.kind]
  if (node.group === 'owner') return prefs.dark ? '#b3b9d8' : '#57596f'
  const kind = node.id.slice(5)
  if (node.group === 'kind' && Object.hasOwn(prefs.colors, kind))
    return prefs.colors[kind as KnowledgeEntryKind]
  return node.color
}

const PREFS_KEY = 'knowframe.knowledge-graph.prefs-v1'
export function readPreferences(): GraphPreferences {
  try {
    const result = GraphPreferencesSchema.safeParse(
      JSON.parse(localStorage.getItem(workspaceStorageKey(PREFS_KEY)) ?? 'null'),
    )
    return result.success ? result.data : DEFAULT_PREFS
  } catch {
    return DEFAULT_PREFS
  }
}
export function savePreferences(settings: GraphPreferences): void {
  try {
    localStorage.setItem(workspaceStorageKey(PREFS_KEY), JSON.stringify(settings))
  } catch {
    // 禁用浏览器存储时，当前视图仍可调整。
  }
}
