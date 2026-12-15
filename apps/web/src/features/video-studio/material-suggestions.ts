/**
 * @file 审核素材建议转为素材需求
 * @description 把生成前审核中“素材”组的建议转换为素材拓展的待确认草稿：目标镜头取建议涉及的分镜并排除需实拍镜头（序号从 0 开始，未指定分镜时留空由用户选择），用途取建议标题、提示词取建议正文（去掉实拍与待补充标记并截断，需用户改写为画面描述），名称按类型与镜头生成且不重复，并遵守素材需求条数上限；全部目标镜头需实拍或正文提到实拍的建议只能上传真实素材，不转换。草稿只追加到编辑区，由用户核对后通过原有保存接口提交。
 */
import {
  isLiveFootageShot,
  VIDEO_LIVE_FOOTAGE_MARK,
  VIDEO_MAX_MATERIAL_NEEDS,
  VIDEO_MAX_MATERIAL_PROMPT,
  VIDEO_MAX_MATERIAL_PURPOSE,
  VIDEO_MAX_REFERENCE_NAME,
  type VideoShot,
} from '@knowframe/shared'
import type { MaterialNeedRow } from './material-needs'
import type { ScriptSuggestion } from './script-review'

type Shot = Pick<VideoShot, 'visual'>

const MISSING_SEGMENT = /\[待补充[：:][^\]]*\]?/g

function stripMarks(text: string): string {
  return text.split(VIDEO_LIVE_FOOTAGE_MARK).join('').replace(MISSING_SEGMENT, '')
}

function singleLine(text: string): string {
  return stripMarks(text).replace(/\s+/g, ' ').trim()
}

function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, max).trim() : text
}

/** 只能用真实素材处理的建议：涉及的分镜全部需实拍，或正文明确提到实拍 */
export function isLiveFootageSuggestion(
  item: Pick<ScriptSuggestion, 'label' | 'detail' | 'shotNumbers'>,
  shots: readonly Shot[],
): boolean {
  const targets = item.shotNumbers.flatMap(n => {
    const shot = shots[n - 1]
    return shot ? [shot] : []
  })
  if (targets.length > 0 && targets.every(isLiveFootageShot)) return true
  return /实拍/.test(`${item.label}${item.detail}`)
}

export function uniqueNeedName(base: string, used: ReadonlySet<string>): string {
  const name = truncate(base, VIDEO_MAX_REFERENCE_NAME)
  if (!used.has(name)) return name
  for (let n = 2; ; n++) {
    const suffix = `-${n}`
    const candidate = truncate(base, VIDEO_MAX_REFERENCE_NAME - suffix.length) + suffix
    if (!used.has(candidate)) return candidate
  }
}

export interface NeedDraftConversion {
  rows: MaterialNeedRow[]
  /** 已转换为草稿的建议 */
  converted: ScriptSuggestion[]
  /** 只能上传实拍素材、未转换的建议 */
  liveOnly: ScriptSuggestion[]
  /** 超出素材需求条数上限、未转换的建议 */
  overLimit: ScriptSuggestion[]
}

/**
 * @param existingNames 编辑区已有的需求名称
 * @param usedSlots 已占用的需求条数（待确认、失败与排队生成中的项）
 */
export function suggestionsToNeedDrafts(
  suggestions: readonly ScriptSuggestion[],
  shots: readonly Shot[],
  existingNames: readonly string[],
  usedSlots: number,
  makeKey: () => string = () => crypto.randomUUID(),
): NeedDraftConversion {
  const used = new Set(existingNames.map(name => name.trim()))
  const result: NeedDraftConversion = { rows: [], converted: [], liveOnly: [], overLimit: [] }
  let room = Math.max(0, VIDEO_MAX_MATERIAL_NEEDS - usedSlots)
  for (const item of suggestions) {
    if (isLiveFootageSuggestion(item, shots)) {
      result.liveOnly.push(item)
      continue
    }
    if (room <= 0) {
      result.overLimit.push(item)
      continue
    }
    room--
    const shotIndexes = [
      ...new Set(
        item.shotNumbers
          .map(n => n - 1)
          .filter(index => {
            const shot = shots[index]
            return shot !== undefined && !isLiveFootageShot(shot)
          }),
      ),
    ].sort((a, b) => a - b)
    const purpose = truncate(singleLine(item.label) || '补充画面参考', VIDEO_MAX_MATERIAL_PURPOSE)
    const prompt = truncate(stripMarks(item.detail).trim() || purpose, VIDEO_MAX_MATERIAL_PROMPT)
    const type = singleLine(item.label.split(' · ')[0] ?? '') || '补充素材'
    const where = shotIndexes.length ? ` 镜头${shotIndexes.map(i => i + 1).join('、')}` : ''
    const name = uniqueNeedName(`${type}${where}`, used)
    used.add(name)
    result.rows.push({ key: makeKey(), shotIndexes, purpose, prompt, name })
    result.converted.push(item)
  }
  return result
}

/** 编辑区追加草稿：名称与当前未保存的行也不重复，超出上限的不追加 */
export function appendNeedDrafts(
  rows: readonly MaterialNeedRow[],
  drafts: readonly MaterialNeedRow[],
  inFlight: number,
): { rows: MaterialNeedRow[]; added: number; dropped: number } {
  const used = new Set(rows.map(row => row.name.trim()))
  const room = Math.max(0, VIDEO_MAX_MATERIAL_NEEDS - rows.length - inFlight)
  const accepted = drafts.slice(0, room).map(draft => {
    const name = uniqueNeedName(draft.name, used)
    used.add(name)
    return { ...draft, name }
  })
  return {
    rows: [...rows, ...accepted],
    added: accepted.length,
    dropped: drafts.length - accepted.length,
  }
}

export function conversionSummary(result: NeedDraftConversion): string {
  const parts: string[] = []
  if (result.rows.length) {
    const unpicked = result.rows.filter(row => !row.shotIndexes.length).length
    parts.push(
      `已添加 ${result.rows.length} 项素材需求草稿，请${unpicked ? '选择目标镜头、' : ''}把提示词改写为画面描述后保存`,
    )
  }
  if (result.liveOnly.length) parts.push(`${result.liveOnly.length} 条涉及实拍，请上传实拍素材`)
  if (result.overLimit.length)
    parts.push(`${result.overLimit.length} 条超出 ${VIDEO_MAX_MATERIAL_NEEDS} 项上限未添加`)
  return parts.join('；')
}
