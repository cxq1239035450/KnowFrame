/**
 * @file 视频审核建议整理
 * @description 按素材、剧本、运镜分组审核意见，每条带上与服务端一致的处理标记键（按评分表中的原始序号，不受排序影响）。把分镜编号解析为可调整的优化范围，保留旧审核中的资料编号与原始建议。
 */
import {
  type Scorecard,
  ScorecardVerdict,
  VideoRevisionTarget,
  type VideoShot,
} from '@knowframe/shared'
import { sortIssues } from '@/components/scorecard'
import { formatSec } from './shots'

export interface ScriptSuggestion {
  /** 处理标记的键：issue-<问题在评分表中的序号>，没有问题列表时为 dim-<维度 key> 或 summary */
  key: string
  label: string
  detail: string
  group: VideoRevisionTarget | 'materials'
  shotNumbers: number[]
}

export const REVIEW_GROUPS = {
  materials: '补充素材',
  [VideoRevisionTarget.SCRIPT]: '优化剧本',
  [VideoRevisionTarget.CAMERA]: '优化运镜',
} as const

/** 审核与优化页的分组页签名称 */
export const REVIEW_GROUP_TABS = {
  materials: '素材',
  [VideoRevisionTarget.SCRIPT]: '剧本',
  [VideoRevisionTarget.CAMERA]: '运镜',
} as const

function suggestionGroup(type: string): ScriptSuggestion['group'] {
  if (/素材|材料|实拍|参考图|首帧|补拍|materials?/i.test(type)) return 'materials'
  if (/运镜|景别|镜头|转场|机位|camera/i.test(type)) return VideoRevisionTarget.CAMERA
  return VideoRevisionTarget.SCRIPT
}

function referencedShots(ref: string, count: number): number[] {
  const found = new Set<number>()
  const normalized = ref.replace(/[[\]]/g, '').replace(/第\s*(\d+)\s*[镜段]/g, 'S$1')
  for (const match of normalized.matchAll(/\bS(\d+)(?:\s*[-–—~至]\s*S?(\d+))?\b/gi)) {
    const start = Number(match[1])
    const end = Number(match[2] ?? match[1])
    if (start < 1 || end > count) continue
    for (let n = start; n <= end; n++) found.add(n)
  }
  return [...found].sort((a, b) => a - b)
}

function makeSuggestion(
  type: string,
  detail: string,
  ref: string,
  shots: readonly VideoShot[],
  key: string,
  groupBy = type,
): ScriptSuggestion {
  const shotNumbers = referencedShots(ref, shots.length)
  const [number] = shotNumbers
  const shot = number && shots[number - 1]
  const location =
    shot && /^\[?S\d+\]?$/i.test(ref)
      ? `第 ${number} 镜（${formatSec(shot.startSec)}–${formatSec(shot.endSec)}）`
      : ref
  return {
    key,
    label: [type, location].filter(Boolean).join(' · '),
    detail: detail.trim(),
    group: suggestionGroup(groupBy),
    shotNumbers,
  }
}

export function scriptSuggestions(
  review: Scorecard,
  shots: readonly VideoShot[],
): ScriptSuggestion[] {
  if (review.issues.length) {
    return sortIssues(review.issues).map(issue =>
      makeSuggestion(
        issue.type,
        issue.description,
        issue.ref?.trim() ?? '',
        shots,
        `issue-${review.issues.indexOf(issue)}`,
      ),
    )
  }
  if (review.verdict === ScorecardVerdict.PASS) return []
  const comments = review.dimensions.filter(item => item.comment.trim())
  if (comments.length)
    return comments.map(item =>
      makeSuggestion(item.label, item.comment, '', shots, `dim-${item.key}`, item.key),
    )
  return review.summary.trim()
    ? [makeSuggestion('审核意见', review.summary, '', shots, 'summary')]
    : []
}

export function suggestionText(item: ScriptSuggestion): string {
  return `【${item.label}】${item.detail}`
}

export function selectedSuggestions(
  suggestions: readonly ScriptSuggestion[],
  selected: readonly number[],
  group?: ScriptSuggestion['group'],
): ScriptSuggestion[] {
  return suggestions.filter((item, i) => selected.includes(i) && (!group || item.group === group))
}

export function revisionScope(
  suggestions: readonly ScriptSuggestion[],
  count: number,
): {
  shotNumbers: number[]
  hint: string | null
} {
  const located = new Set(suggestions.flatMap(item => item.shotNumbers))
  const all = Array.from({ length: count }, (_, i) => i + 1)
  if (!located.size) {
    return { shotNumbers: all, hint: '未指定分镜，默认选中全部镜头。请确认或缩小范围。' }
  }
  return {
    shotNumbers: all.filter(number => located.has(number)),
    hint: suggestions.some(item => !item.shotNumbers.length)
      ? '部分建议未指定分镜。默认选中明确涉及的镜头，可按需增加。'
      : null,
  }
}
