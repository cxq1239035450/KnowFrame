/**
 * @file 全局拍摄设定
 * @description 使用任务已有的全局提示词保存结构化拍摄要求。编辑设定保留原有自由文本，未设定的旧任务保持原样。
 */
import { z } from 'zod'
/** 显式选择工业产品设定时才替换通用人物运镜提示，已有片段保留原来的素材匹配。 */
export const PRODUCT_DIRECTION_PREFIX = '工业产品一致性'
export const productDirection = {
  产品与人物:
    PRODUCT_DIRECTION_PREFIX +
    '。以同一件产品的设定图为准，保持轮廓、材质、颜色和连接件的数量、朝向及比例。只展示产品，不出现人物。',
  场景与布局: '延用同一空间坐标，保持接口位置和管线方向。切换场景后以该段场景参考为准。',
  运镜与动作: '保持主轴朝向和运动方向。用连续推拉或同轴切换景别，零件相对位置稳定。',
  光线与色彩: '统一主光方向、白平衡和金属反射强度。',
  禁止事项: '禁止新增或消失的部件、镜像翻转、结构拉伸、虚构铭牌与仪表读数。',
} as const
export const directionFields = [
  '产品与人物',
  '场景与布局',
  '运镜与动作',
  '光线与色彩',
  '声音与节奏',
  '禁止事项',
] as const
export const DirectionSchema = z.record(z.string(), z.string().max(300))
export type Direction = z.infer<typeof DirectionSchema>
const marker = '【全局拍摄设定】'
const block =
  /^【全局拍摄设定】\n((?:(?:产品与人物|场景与布局|运镜与动作|光线与色彩|声音与节奏|禁止事项)：[^\n]+\n)+)【设定结束】(?:\n\n|$)/
export function readDirection(prompt: string): Direction {
  const lines = block.exec(prompt)?.[1]?.trim().split('\n') ?? []
  return Object.fromEntries(
    lines.map(line => [line.slice(0, line.indexOf('：')), line.slice(line.indexOf('：') + 1)]),
  )
}
export function applyDirection(prompt: string, fields: Direction): string {
  const body = prompt.replace(block, '')
  const list = directionFields.flatMap(key =>
    fields[key]?.trim() ? [key + '：' + fields[key].replace(/[\r\n]+/g, ' ').trim()] : [],
  )
  return list.length ? [marker, ...list, '【设定结束】', '', body].join('\n').trimEnd() : body
}
