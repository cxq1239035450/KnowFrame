/**
 * @file Agent 调用记录服务
 * @description 在当前工作空间记录执行和业务反馈。记录故障只发出脱敏告警，不触发业务重试，反馈仅绑定唯一可证明的调用。
 */
import { randomUUID } from 'node:crypto'
import { Injectable, Logger } from '@nestjs/common'
import { DataSource, type EntityManager } from 'typeorm'
import { z } from 'zod'
import {
  AgentCallStatus,
  AgentFeedbackKind,
  AgentFeedbackSchema,
  AgentOperation,
  type AgentFeedback,
} from '@knowframe/shared'
import { currentWorkspaceId } from '@common/workspace/workspace-context'
import {
  beginAttempt,
  digest,
  finishAttempt,
  runWithEvidence,
  type AgentInvocation,
  type RunEvidence,
} from './agent-attempt'

type Script = typeof AgentOperation.DRAFT_VIDEO_SCRIPT
export type FeedbackTarget =
  | { operation: AgentOperation; key: string }
  | { operation: Script; subjectId: string; revision: number }
  | { operation: Script; artifactId: string }
type FeedbackEvent = Omit<AgentFeedback, 'createdAt'> & { eventKey: string }
const receipt = z.object({ id: z.uuid(), attempt: z.int().positive() })

@Injectable()
export class AgentTraceService {
  private readonly logger = new Logger(AgentTraceService.name)
  constructor(private readonly db: DataSource) {}

  async run<T>(input: AgentInvocation, execute: () => Promise<T>): Promise<T> {
    if (!currentWorkspaceId()) return execute()
    const started = await this.record('start', input.operation, async manager => {
      const { attempt, subjectId, parentKeyHash } = beginAttempt(input)
      // 冲突更新由 PG 串行分配序号，先发后到的结果只能改写自己的槽位。
      const rows: unknown = await manager.query(
        `INSERT INTO kf_workspace.agent_calls AS c (id, operation, key_hash, subject_id, parent_key_hash, attempts)
          VALUES ($1,$2,$3,$4,$5,jsonb_build_array($6::jsonb))
          ON CONFLICT (workspace_id, operation, key_hash) DO UPDATE
          SET attempts=c.attempts || jsonb_build_array($6::jsonb ||
            jsonb_build_object('attempt',jsonb_array_length(c.attempts)+1)), updated_at=clock_timestamp()
          RETURNING id, jsonb_array_length(attempts) AS attempt`,
        [
          randomUUID(),
          input.operation,
          digest(input.input.idempotencyKey),
          subjectId,
          parentKeyHash,
          JSON.stringify(attempt),
        ],
      )
      return receipt.array().length(1).parse(rows)[0]
    })
    if (!started) return execute()
    const evidence: RunEvidence = { reused: null, runHash: null }
    const start = performance.now()
    const finish = (result: { value: unknown } | { error: unknown }) => {
      // 结束写入可能需要等待连接，不能把这段等待算到模型耗时里。
      const timing = {
        finishedAt: new Date().toISOString(),
        durationMs: Math.round(performance.now() - start),
      }
      return this.record('finish', input.operation, async manager => {
        const patch = finishAttempt(result, evidence, timing)
        await manager.query(
          `UPDATE kf_workspace.agent_calls SET updated_at=clock_timestamp(),
           attempts=jsonb_set(attempts,ARRAY[$2::text],(attempts -> $2::int) || $3::jsonb,false)
         WHERE id=$1 AND attempts -> $2::int ->> 'status'=$4`,
          [started.id, started.attempt - 1, JSON.stringify(patch), AgentCallStatus.RUNNING],
        )
      })
    }
    try {
      const value = await runWithEvidence(evidence, execute)
      await finish({ value })
      return value
    } catch (error) {
      await finish({ error })
      throw error
    }
  }

  async feedback(target: FeedbackTarget, event: FeedbackEvent): Promise<void> {
    if (!currentWorkspaceId()) return
    await this.record('feedback', target.operation, async manager => {
      const { kind, revision, artifactId, ...details } = AgentFeedbackSchema.omit({
        createdAt: true,
      }).parse(event)
      const hash = digest(z.string().min(1).max(128).parse(event.eventKey))
      const match = feedbackMatch(target)
      // 同版由多批调用共同产出，或同一成片跨版本复用时，不将一次反馈算到任意单条调用上。
      await manager.query(
        `WITH matches AS (${match.sql} LIMIT 2)
         INSERT INTO kf_workspace.agent_call_feedback
          (id,call_id,event_key_hash,kind,revision,artifact_id,details)
         SELECT $1,id,$2,$3,COALESCE(revision,$4::integer),$5,$6::jsonb
         FROM matches WHERE (SELECT count(*) FROM matches)=1
         ON CONFLICT (workspace_id,call_id,event_key_hash) DO NOTHING`,
        [
          randomUUID(),
          hash,
          kind,
          revision ?? null,
          artifactId ?? null,
          JSON.stringify(details),
          target.operation,
          ...match.params,
        ],
      )
    })
  }

  private async record<T>(
    phase: string,
    operation: AgentOperation,
    write: (manager: EntityManager) => Promise<T>,
  ): Promise<T | undefined> {
    // 只给记录事务设置超时。连接池繁忙时先放行业务，迟到的事务不能再补写过期的 running。
    let expired = false
    let timer: NodeJS.Timeout
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        expired = true
        reject(new Error('Agent 记录等待连接超时'))
      }, 1500)
    })
    try {
      const transaction = this.db.transaction(async manager => {
        if (expired) return undefined
        clearTimeout(timer)
        await manager.query(
          "SET LOCAL lock_timeout = '500ms'; SET LOCAL statement_timeout = '1500ms'",
        )
        return write(manager)
      })
      return await Promise.race([transaction, timeout])
    } catch {
      this.logger.warn({ msg: 'Agent 调用记录写入失败', operation, phase })
      return undefined
    } finally {
      clearTimeout(timer!)
    }
  }
}

/** $1 ~ $6 是事件，$7 为能力，匹配参数从 $8 开始。 */
function feedbackMatch(target: FeedbackTarget): { sql: string; params: unknown[] } {
  if ('key' in target)
    return {
      sql: 'SELECT id, NULL::integer AS revision FROM kf_workspace.agent_calls WHERE operation=$7 AND key_hash=$8',
      params: [digest(target.key)],
    }
  const source = `SELECT DISTINCT c.id, f.revision FROM kf_workspace.agent_calls c
    JOIN kf_workspace.agent_call_feedback f ON c.id=f.call_id
    WHERE c.operation=$7 AND f.kind=$8`
  if ('artifactId' in target)
    return {
      sql: source + ' AND f.artifact_id=$9',
      params: [AgentFeedbackKind.COMPOSE, target.artifactId],
    }
  // 各批反馈分开提交。即使某批丢失，也不能把多批共同完成的草稿当作单批的作品。
  return {
    sql:
      source +
      ` AND c.subject_id=$9 AND f.revision=$10 AND
      COALESCE(f.details #>> '{metrics,batchCount}','1')='1'`,
    params: [AgentFeedbackKind.OUTPUT, target.subjectId, target.revision],
  }
}
