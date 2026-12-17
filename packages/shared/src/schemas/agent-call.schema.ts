/**
 * @file Agent 调用查询契约
 * @description 按逻辑调用分页，详情提供脱敏的执行尝试、知识版本和业务反馈，不公开原文与幂等键。
 */
import { z } from 'zod'
import { AgentCallStatus, AgentFeedbackKind, AgentOperation } from '../enums/agent-call.enum'
import { PaginationQuerySchema, pageResultSchema } from './common.schema'

const digest = z.string().regex(/^[a-f0-9]{64}$/)
const count = z.int().nonnegative()
const label = z.string().min(1).max(100)
const execution = {
  status: z.enum(AgentCallStatus),
  provider: label,
  engine: label,
  durationMs: count.nullable(),
  startedAt: z.iso.datetime(),
}

export const AgentCallQuerySchema = PaginationQuerySchema.extend({
  operation: z.enum(AgentOperation).optional(),
  status: z.enum(AgentCallStatus).optional(),
  subjectId: z.uuid().optional(),
}).strict()
export type AgentCallQuery = z.infer<typeof AgentCallQuerySchema>

export const AgentCallSchema = z.object({
  id: z.uuid(),
  operation: z.enum(AgentOperation),
  subjectId: z.uuid().nullable(),
  parentId: z.uuid().nullable(),
  ...execution,
  attemptCount: z.int().positive(),
  feedbackCount: count,
  updatedAt: z.iso.datetime(),
})
export type AgentCall = z.infer<typeof AgentCallSchema>
export const AgentCallPageSchema = pageResultSchema(AgentCallSchema)
export type AgentCallPage = z.infer<typeof AgentCallPageSchema>

export const AgentCallAttemptSchema = z.object({
  ...execution,
  attempt: z.int().positive(),
  finishedAt: z.iso.datetime().nullable(),
  inputHash: digest,
  outputHash: digest.nullable(),
  promptHash: digest.nullable(),
  policyVersion: label,
  reused: z.boolean().nullable(),
  runHash: digest.nullable(),
  errorKind: label.nullable(),
  retryable: z.boolean().nullable(),
  references: z.array(z.object({ entryId: z.uuid(), version: z.int().positive() })),
  revision: count.optional(),
})
export type AgentCallAttempt = z.infer<typeof AgentCallAttemptSchema>

export const AgentFeedbackSchema = z.object({
  kind: z.enum(AgentFeedbackKind),
  revision: count.optional(),
  score: z.number().optional(),
  metrics: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,39}$/), z.number()).optional(),
  artifactId: z.uuid().optional(),
  fingerprint: digest.optional(),
  createdAt: z.iso.datetime(),
})
export type AgentFeedback = z.infer<typeof AgentFeedbackSchema>

export const AgentCallDetailSchema = AgentCallSchema.extend({
  attempts: z.array(AgentCallAttemptSchema),
  feedback: z.array(AgentFeedbackSchema),
})
export type AgentCallDetail = z.infer<typeof AgentCallDetailSchema>
