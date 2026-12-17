/**
 * @file Agent 尝试摘要与运行证据
 * @description 对输入输出做稳定摘要，异步上下文仅携带当前运行的复用证据，错误分类不保留异常文本。
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import {
  AgentCallAttemptSchema,
  AgentCallStatus,
  type AgentCallAttempt,
  type AgentOperation,
} from '@knowframe/shared'
import { IntegrationError } from '@integrations/integration.error'

export interface AgentInvocation {
  operation: AgentOperation
  provider: string
  engine: string
  input: {
    idempotencyKey: string
    prompt?: string
    timeoutMs?: number
    trace?: {
      subjectId: string
      revision?: number
      parentKey?: string
      references?: AgentCallAttempt['references']
    }
  }
}

export type RunEvidence = Pick<AgentCallAttempt, 'reused' | 'runHash'>
const context = new AsyncLocalStorage<RunEvidence>()
export function runWithEvidence<T>(evidence: RunEvidence, execute: () => Promise<T>): Promise<T> {
  return context.run(evidence, execute)
}

export function markAgentRun(runId: string, reused: boolean): void {
  const evidence = context.getStore()
  if (evidence) {
    evidence.runHash = digest(runId)
    evidence.reused = reused
  }
}

export function digest(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

function canonical(value: unknown): unknown {
  if (value instanceof Uint8Array)
    return { bytes: createHash('sha256').update(value).digest('hex') }
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, canonical(v)]),
    )
  }
  return value
}

function parentOf(key: string): string | undefined {
  if (/-chapter-\d+-retry$/.test(key)) return key.slice(0, -6)
  if (/-chapter-\d+$/.test(key)) return key.replace(/-chapter-\d+$/, '')
  const step = key.match(/^(.*-step-)(\d+)$/)
  if (step && Number(step[2]) > 1) return step[1] + String(Number(step[2]) - 1)
  return undefined
}

export function beginAttempt(invocation: AgentInvocation): {
  subjectId: string | null
  parentKeyHash: string | null
  attempt: AgentCallAttempt
} {
  const { idempotencyKey, trace, timeoutMs: _timeoutMs, ...payload } = invocation.input
  const candidate =
    trace?.subjectId ?? idempotencyKey.match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i)?.[0]
  const parent = parentOf(idempotencyKey) ?? trace?.parentKey
  return {
    subjectId: z.uuid().safeParse(candidate).data ?? null,
    parentKeyHash: parent ? digest(parent) : null,
    attempt: AgentCallAttemptSchema.parse({
      attempt: 1,
      status: AgentCallStatus.RUNNING,
      provider: invocation.provider,
      engine: invocation.engine,
      startedAt: new Date().toISOString(),
      durationMs: null,
      finishedAt: null,
      inputHash: digest(JSON.stringify(canonical(payload))),
      outputHash: null,
      promptHash: payload.prompt === undefined ? null : digest(payload.prompt),
      policyVersion: 'agent-port-v1',
      reused: null,
      runHash: null,
      errorKind: null,
      retryable: null,
      references: trace?.references ?? [],
      revision: trace?.revision,
    }),
  }
}

function classify(error: unknown): string {
  const text = error instanceof Error ? error.message : ''
  if (/timeout|timed out|超时/i.test(text)) return 'timeout'
  if (/拒绝的操作|权限|denied|forbidden/i.test(text)) return 'permission'
  if (/结构化|返回格式|空回复|json/i.test(text) || error instanceof z.ZodError)
    return 'invalid_response'
  return error instanceof IntegrationError ? 'integration' : 'unknown'
}

export function finishAttempt(
  result: { value: unknown } | { error: unknown },
  evidence: RunEvidence,
  completion: { durationMs: number; finishedAt: string },
): Partial<AgentCallAttempt> {
  const timing = { ...evidence, ...completion }
  if ('error' in result)
    return {
      ...timing,
      status: AgentCallStatus.FAILED,
      errorKind: classify(result.error),
      retryable: result.error instanceof IntegrationError ? result.error.retryable : null,
    }
  const output = canonical(result.value)
  if (output && typeof output === 'object' && 'durationMs' in output)
    Reflect.deleteProperty(output, 'durationMs')
  return {
    ...timing,
    status: AgentCallStatus.SUCCEEDED,
    outputHash: output === undefined ? null : digest(JSON.stringify(output)),
  }
}
