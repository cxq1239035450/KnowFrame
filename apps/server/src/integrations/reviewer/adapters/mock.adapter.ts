/**
 * @file bot 校验 mock 适配器
 * @description 不调用外部服务：按材料哈希为每个维度生成确定性的分数，总分为维度均分乘以 10，低于 70 分时附带一条问题；用于本地开发与测试。
 */
import { createHash } from 'crypto'
import {
  SCORECARD_SUBJECT_LABELS,
  ScorecardIssueSeverity,
  ScorecardVerdict,
  type ScorecardSubject,
} from '@knowframe/shared'
import type { EngineInfo } from '../../integration.types'
import type { ReviewInput, ReviewResult, ReviewerPort } from '../reviewer.port'

const PASS_SCORE = 70
const REVISE_SCORE = 50

export class MockReviewerAdapter implements ReviewerPort {
  readonly engine: EngineInfo = { id: 'mock', label: '本地模拟 bot（确定性评分）' }

  reviewerOf(subject: ScorecardSubject): EngineInfo {
    return { id: `mock-${subject}`, label: `模拟${SCORECARD_SUBJECT_LABELS[subject]}校验 bot` }
  }

  async review(input: ReviewInput): Promise<ReviewResult> {
    const digest = createHash('sha256').update(input.material).digest()
    const dimensions = input.dimensions.map((dimension, index) => ({
      key: dimension.key,
      label: dimension.label,
      score: 5 + ((digest[index] ?? 0) % 6),
      comment: `模拟评语：${dimension.description}`,
    }))
    const score = Math.round(
      (dimensions.reduce((sum, d) => sum + d.score, 0) / dimensions.length) * 10,
    )
    const verdict =
      score >= PASS_SCORE
        ? ScorecardVerdict.PASS
        : score >= REVISE_SCORE
          ? ScorecardVerdict.REVISE
          : ScorecardVerdict.FAIL
    return {
      scorecard: {
        subject: input.subject,
        verdict,
        score,
        dimensions,
        issues:
          score < PASS_SCORE
            ? [
                {
                  type: '模拟问题',
                  severity: ScorecardIssueSeverity.MEDIUM,
                  description: '模拟 bot 认为整体质量偏低',
                  ref: null,
                },
              ]
            : [],
        summary: `模拟 bot 校验完成，总分 ${score}`,
        reviewer: this.reviewerOf(input.subject),
        reviewedAt: new Date(0).toISOString(),
      },
      durationMs: 0,
    }
  }
}
