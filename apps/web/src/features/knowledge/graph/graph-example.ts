/**
 * @file 空库图谱交互示例
 * @description 示例为虚构的外贸选题，只有主动选择体验时才展示，永不参与检索、详情请求或落库。
 */
import type { KnowledgeEntryKind, KnowledgeGraphEntry } from '@knowframe/shared'

const topics: [KnowledgeEntryKind, string, number[]?][] = [
  ['enterprise', '远山户外 · 品牌画像'],
  ['source', '轻量化露营装备趋势'],
  ['source', '海外采购季节分布'],
  ['source', '露营灯防水测试标准'],
  ['source', '折叠桌材质对比'],
  ['persona', '户外用品经销商'],
  ['persona', '北美家庭露营人群'],
  ['persona', '欧洲自驾旅行用户'],
  ['trend', '开箱实测的开场节奏'],
  ['trend', '场景对比类内容规律'],
  ['trend', '夜间实拍的互动表现'],
  ['analysis', '折叠桌承重实测'],
  ['analysis', '帐篷快速搭建演示'],
  ['analysis', '露营灯雨天实测'],
  ['analysis', '车尾箱收纳演示'],
  ['work', '露营灯选购指南', [3, 10, 13]],
  ['work', '家庭露营装备清单', [1, 6, 12]],
  ['work', '折叠桌工厂实拍', [4, 5, 11]],
  ['work', '自驾收纳短片', [7, 9, 14]],
  ['work', '经销商产品手册', [0, 2, 5]],
]
export const EXAMPLE_NAMES = new Map([['outdoor', '远山户外']])
export const EXAMPLE_ENTRIES: KnowledgeGraphEntry[] = topics.map(([kind, title, refs], i) => ({
  id: String(i),
  title,
  kind,
  category: null,
  profileId: [0, 5, 8, 11, 13, 19].includes(i) ? 'outdoor' : null,
  currentVersion: 1,
  updatedAt: '2026-01-01T00:00:00Z',
  createdAt: '2026-01-01T00:00:00Z',
  sourceUrl: [1, 2, 4].includes(i) ? 'https://example.org/' + i : null,
  relatedIds: (refs ?? []).map(String),
}))
