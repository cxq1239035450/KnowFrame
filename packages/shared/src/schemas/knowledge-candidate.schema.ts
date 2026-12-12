/**
 * @file 入库审批 schema
 * @description 定义入库候选（采集资料、视频分析结论，含归属企业）、Agent 的入库评估、人工审批请求与审批统计；候选只有人工审批通过后才写入知识库。
 */
import { z } from 'zod'
import {
  KNOWLEDGE_CANDIDATE_DEFAULT_DECIDER,
  KNOWLEDGE_CANDIDATE_MAX_DECIDER,
  KNOWLEDGE_CANDIDATE_MAX_NOTE,
} from '../constants/knowledge.constants'
import {
  KnowledgeAssessmentRecommendation,
  KnowledgeCandidateDecision,
  KnowledgeCandidateSource,
  KnowledgeCandidateStatus,
  KnowledgeEntryKind,
} from '../enums/knowledge.enum'
import { ScorecardSchema } from './bot-review.schema'
import { PaginationQuerySchema } from './common.schema'

/** Agent 对能否入库的评估 */
export const KnowledgeAssessmentSchema = z.object({
  recommendation: z.enum(KnowledgeAssessmentRecommendation),
  /** 入库价值，0–100 */
  score: z.number().int().min(0).max(100),
  reasons: z.array(z.string().min(1).max(500)).min(1).max(10),
  /** 建议使用的条目标题，沿用原标题时为 null */
  suggestedTitle: z.string().min(1).max(200).nullable(),
  engine: z.string(),
  assessedAt: z.iso.datetime(),
})
export type KnowledgeAssessment = z.infer<typeof KnowledgeAssessmentSchema>

/** 人工审批记录 */
const KnowledgeCandidateDecisionRecordSchema = z.object({
  decision: z.enum(KnowledgeCandidateDecision),
  decidedBy: z.string(),
  note: z.string().nullable(),
  decidedAt: z.iso.datetime(),
})

/** 入库候选 */
export const KnowledgeCandidateSchema = z.object({
  id: z.uuid(),
  source: z.enum(KnowledgeCandidateSource),
  /** 来源对象 id：情报资料 id 或视频分析 id */
  sourceRef: z.string(),
  /** 写入知识库时使用的幂等键 */
  sourceKey: z.string(),
  kind: z.enum(KnowledgeEntryKind),
  title: z.string(),
  content: z.string(),
  sourceUrl: z.string().nullable(),
  category: z.string().nullable(),
  /** 归属企业画像 id，旧版未归属记录不对工作空间开放 */
  profileId: z.uuid().nullable(),
  status: z.enum(KnowledgeCandidateStatus),
  assessment: KnowledgeAssessmentSchema.nullable(),
  assessError: z.string().nullable(),
  /** 来源对象的 bot 评分表（采集批次或视频分析） */
  scorecard: ScorecardSchema.nullable(),
  decision: KnowledgeCandidateDecisionRecordSchema.nullable(),
  /** 审批通过后写入的知识条目 */
  entryId: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type KnowledgeCandidate = z.infer<typeof KnowledgeCandidateSchema>

/** 入库候选列表查询 */
export const KnowledgeCandidateListQuerySchema = PaginationQuerySchema.extend({
  status: z.enum(KnowledgeCandidateStatus).optional(),
  source: z.enum(KnowledgeCandidateSource).optional(),
  /** 只允许当前工作空间的企业 id，缺省时沿用当前工作空间 */
  profileId: z.uuid().optional(),
})
export type KnowledgeCandidateListQuery = z.infer<typeof KnowledgeCandidateListQuerySchema>

/** 人工审批；只能审批 pending 状态的候选 */
export const DecideKnowledgeCandidateRequestSchema = z.object({
  decision: z.enum(KnowledgeCandidateDecision),
  note: z
    .string()
    .trim()
    .max(KNOWLEDGE_CANDIDATE_MAX_NOTE)
    .optional()
    .transform(v => v || undefined),
  decidedBy: z
    .string()
    .trim()
    .min(1)
    .max(KNOWLEDGE_CANDIDATE_MAX_DECIDER)
    .default(KNOWLEDGE_CANDIDATE_DEFAULT_DECIDER),
})
export type DecideKnowledgeCandidateRequest = z.infer<typeof DecideKnowledgeCandidateRequestSchema>

/** 各状态的候选数量，用于菜单角标 */
export const KnowledgeCandidateStatsSchema = z.object({
  assessing: z.number().int().min(0),
  pending: z.number().int().min(0),
  approved: z.number().int().min(0),
  rejected: z.number().int().min(0),
  failed: z.number().int().min(0),
})
export type KnowledgeCandidateStats = z.infer<typeof KnowledgeCandidateStatsSchema>
