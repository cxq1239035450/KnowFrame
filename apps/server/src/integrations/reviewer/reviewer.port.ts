/**
 * @file bot 校验能力接口
 * @description 定义由 bot（如 Rakazo）校验业务结果并生成结构化评分表的接口与注入 token；每类校验对象使用不同的 bot，业务模块只组织待审材料，评分表格式与校验由适配器负责。
 */
import type { Scorecard, ScorecardDimensionSpec, ScorecardSubject } from '@knowframe/shared'
import type { EngineInfo } from '../integration.types'

export const REVIEWER_PORT = Symbol('REVIEWER_PORT')

export interface ReviewInput {
  /** 幂等键：相同键的重复调用尽量复用同一次 bot 任务 */
  idempotencyKey: string
  subject: ScorecardSubject
  /** 待审材料（Markdown），由业务模块组织：说明背景、列出全部待审内容并为每项标注定位编号 */
  material: string
  /** 评分维度，评分表必须且只能包含这些维度 */
  dimensions: readonly ScorecardDimensionSpec[]
  timeoutMs: number
}

export interface ReviewResult {
  scorecard: Scorecard
  durationMs: number
}

export interface ReviewerPort {
  /** 当前使用的校验服务 */
  readonly engine: EngineInfo
  /** 某类校验对象使用的 bot */
  reviewerOf(subject: ScorecardSubject): EngineInfo
  /** 校验材料并返回评分表 */
  review(input: ReviewInput): Promise<ReviewResult>
}
