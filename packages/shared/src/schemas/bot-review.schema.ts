/**
 * @file bot 校验 schema
 * @description 定义 bot 生成的评分表（总分、各维度分数与评语、问题列表、总结）以及附在业务对象上的校验状态；评分表由接入层校验后保存，前端只读展示。
 */
import { z } from 'zod'
import {
  SCORECARD_DIMENSION_MAX_SCORE,
  SCORECARD_MAX_SCORE,
} from '../constants/bot-review.constants'
import {
  BotReviewStatus,
  ScorecardIssueSeverity,
  ScorecardSubject,
  ScorecardVerdict,
} from '../enums/bot-review.enum'

/** 单个评分维度 */
const ScorecardDimensionSchema = z.object({
  key: z.string().min(1).max(40),
  label: z.string().min(1).max(40),
  score: z.number().int().min(0).max(SCORECARD_DIMENSION_MAX_SCORE),
  comment: z.string().max(1000),
})

/** 评分表中的问题 */
const ScorecardIssueSchema = z.object({
  /** 问题类型，如“来源失效”“时间码不符” */
  type: z.string().min(1).max(40),
  severity: z.enum(ScorecardIssueSeverity),
  description: z.string().min(1).max(1000),
  /** 问题定位：资料序号、视频时间码或脚本分段；无法定位时为 null */
  ref: z.string().max(100).nullable(),
})

/** 评分表 */
export const ScorecardSchema = z.object({
  subject: z.enum(ScorecardSubject),
  verdict: z.enum(ScorecardVerdict),
  score: z.number().int().min(0).max(SCORECARD_MAX_SCORE),
  dimensions: z.array(ScorecardDimensionSchema).min(1),
  issues: z.array(ScorecardIssueSchema),
  summary: z.string().max(4000),
  /** 给出评分表的 bot */
  reviewer: z.object({ id: z.string(), label: z.string() }),
  reviewedAt: z.iso.datetime(),
  /** 给出评分时采用的评分规则版本；目前只有视频脚本生成前审核记录，旧评分表没有 */
  rubricVersion: z.number().int().positive().optional(),
})
export type Scorecard = z.infer<typeof ScorecardSchema>

/** 业务对象上的 bot 校验状态；completed 时 scorecard 不为空，failed 时 error 不为空 */
export const BotReviewSchema = z.object({
  status: z.enum(BotReviewStatus),
  scorecard: ScorecardSchema.nullable(),
  error: z.string().nullable(),
  /** 校验正在队列中执行 */
  running: z.boolean(),
  updatedAt: z.iso.datetime().nullable(),
})
export type BotReview = z.infer<typeof BotReviewSchema>
