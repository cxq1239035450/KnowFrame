/**
 * @file 审核 schema
 * @description 定义提交审核结论的请求与审核记录结构；打回时必须给出问题列表供返工使用。
 */
import { z } from 'zod'
import { ReviewDecision } from '../enums/review.enum'

/** 提交审核请求 */
export const CreateReviewSchema = z
  .object({
    decision: z.enum(ReviewDecision),
    comments: z.string().trim().max(2000).default(''),
    issues: z.array(z.string().trim().min(1).max(500)).max(50).default([]),
  })
  .refine(v => v.decision !== ReviewDecision.REJECTED || v.issues.length > 0, {
    message: '打回时必须填写至少一个问题',
    path: ['issues'],
  })
export type CreateReviewInput = z.infer<typeof CreateReviewSchema>

/** 审核记录 */
export const ReviewSchema = z.object({
  id: z.uuid(),
  taskId: z.uuid(),
  /** 对应的制作轮次，首轮为 0 */
  round: z.number().int().min(0),
  decision: z.enum(ReviewDecision),
  comments: z.string(),
  issues: z.array(z.string()),
  createdAt: z.iso.datetime(),
})
export type Review = z.infer<typeof ReviewSchema>
