/**
 * @file 分镜分批审核
 * @description 每批保留全片背景、原始镜号和真实生成组边界。全部分批成功后交原审核器汇总，不改评分规则或用部分结果放行。
 */
import type { ReviewerPort, ReviewInput, ReviewResult } from '@integrations/reviewer/reviewer.port'
import { buildScriptReviewMaterial, type ScriptReviewMaterialInput } from './script-review-material'

export function reviewRanges({
  shots,
}: Pick<ScriptReviewMaterialInput, 'shots'>): Array<[number, number]> {
  const batches: Array<[number, number]> = []
  let start = 0,
    chars = 0
  for (const [i, s] of shots.entries()) {
    const size = JSON.stringify(s).length
    if (i > start && (i - start >= 8 || chars + size > 16000)) {
      batches.push([start, i])
      start = i
      chars = 0
    }
    chars += size
  }
  batches.push([start, shots.length])
  return batches
}

export async function reviewStoryboard(
  reviewer: Pick<ReviewerPort, 'review'>,
  input: ScriptReviewMaterialInput,
  request: Omit<ReviewInput, 'material'>,
): Promise<ReviewResult> {
  const ranges = reviewRanges(input)
  if (ranges.length === 1)
    return reviewer.review({ ...request, material: buildScriptReviewMaterial(input) })
  const key = request.idempotencyKey
  const guidance = request.guidance ?? ''
  const results: Array<{ range: string; summary: string; verdict: string; score: number }> = []
  const issues: ReviewResult['scorecard']['issues'] = []
  let durationMs = 0
  for (const [start, end] of ranges) {
    const range = 'S' + (start + 1) + '–S' + end
    const part = await reviewer.review({
      ...request,
      idempotencyKey: key + '-shots-' + start + '-' + end,
      material: buildScriptReviewMaterial(input, start, end),
      guidance:
        guidance +
        '\n本批只检查 ' +
        range +
        '，保留原镜号。未列出的镜头由其他批次审核，不视作缺镜。',
    })
    const { scorecard } = part
    results.push({
      range,
      summary: scorecard.summary.slice(0, 240),
      verdict: scorecard.verdict,
      score: scorecard.score,
    })
    issues.push(...scorecard.issues)
    durationMs += part.durationMs
  }
  const summary = await reviewer.review({
    ...request,
    idempotencyKey: key + '-overview',
    guidance:
      guidance +
      '\n依据完整脚本与全部批次结论综合评分，检查跨批连贯性。分镜明细已逐批检查，额外列出全片问题即可。',
    material:
      buildScriptReviewMaterial(input, 0, 0) + '\n## 分镜审核记录\n' + JSON.stringify(results),
  })
  const seen = new Set<string>()
  const combined = [...issues, ...summary.scorecard.issues].filter(issue => {
    const value = JSON.stringify(issue)
    if (seen.has(value)) return false
    seen.add(value)
    return true
  })
  return {
    durationMs: durationMs + summary.durationMs,
    scorecard: { ...summary.scorecard, issues: combined },
  }
}
