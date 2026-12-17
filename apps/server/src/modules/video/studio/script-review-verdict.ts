/**
 * @file 生成前审核总分与结论
 * @description 纯函数：按 bot 给出的维度分与问题严重度计算生成前审核的总分和结论，替换 bot 自行给出的取值，让同样的评分得到同样的结论。只用于视频脚本的生成前审核。
 */
import {
  dimensionAverageScore100,
  type Scorecard,
  ScorecardIssueSeverity,
  ScorecardVerdict,
} from '@knowframe/shared'

/** 总分达到该值且没有高严重度问题时合格 */
export const SCRIPT_REVIEW_PASS_SCORE = 75
/** 总分低于该值时不合格 */
export const SCRIPT_REVIEW_FAIL_SCORE = 50
/** 任一维度不高于该分（评分标准中的“无法生成”）时不合格 */
export const SCRIPT_REVIEW_BLOCKING_DIMENSION_SCORE = 2

/** 总分为各维度平均分换算到百分制；结论先判不合格，再判合格，其余为需修改 */
export function scoreScriptReview(scorecard: Scorecard): Scorecard {
  const { dimensions, issues } = scorecard
  if (dimensions.length === 0) return scorecard
  const score = dimensionAverageScore100(scorecard)
  const blocked = dimensions.some(item => item.score <= SCRIPT_REVIEW_BLOCKING_DIMENSION_SCORE)
  const hasHigh = issues.some(issue => issue.severity === ScorecardIssueSeverity.HIGH)
  const verdict =
    score < SCRIPT_REVIEW_FAIL_SCORE || blocked
      ? ScorecardVerdict.FAIL
      : score >= SCRIPT_REVIEW_PASS_SCORE && !hasHigh
        ? ScorecardVerdict.PASS
        : ScorecardVerdict.REVISE
  return { ...scorecard, score, verdict }
}
