/**
 * @file Agent 调用只读查询
 * @description 仅查询当前企业视图，列表只加载末次尝试摘要，详情根据调用 ID 展开并经共享契约过滤。
 */
import { Injectable } from '@nestjs/common'
import { DataSource } from 'typeorm'
import { z } from 'zod'
import {
  AgentCallDetailSchema,
  AgentCallPageSchema,
  type AgentCallDetail,
  type AgentCallPage,
  type AgentCallQuery,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'

const summary = `
  c.id, c.operation, c.subject_id AS "subjectId", parent.id AS "parentId",
  c.attempts -> -1 ->> 'status' AS status, c.attempts -> -1 ->> 'engine' AS engine,
  c.attempts -> -1 ->> 'provider' AS provider, c.attempts -> -1 ->> 'startedAt' AS "startedAt",
  (c.attempts -> -1 ->> 'durationMs')::float8 AS "durationMs",
  jsonb_array_length(c.attempts) AS "attemptCount",
  (SELECT count(*)::int FROM kf_workspace.agent_call_feedback f WHERE f.call_id=c.id) AS "feedbackCount",
  c.updated_at AS "updatedAt"`
const source = `FROM kf_workspace.agent_calls c
  LEFT JOIN kf_workspace.agent_calls parent ON parent.operation=c.operation AND parent.key_hash=c.parent_key_hash`
const filter = `WHERE ($1::varchar IS NULL OR c.operation=$1)
  AND ($2::varchar IS NULL OR c.attempts -> -1 ->> 'status'=$2)
  AND ($3::uuid IS NULL OR c.subject_id=$3)`
const storedSummary = z
  .object({ updatedAt: z.coerce.date() })
  .passthrough()
  .transform(row => ({
    ...row,
    updatedAt: row.updatedAt.toISOString(),
  }))

@Injectable()
export class AgentCallService {
  constructor(private readonly db: DataSource) {}

  async list(query: AgentCallQuery): Promise<AgentCallPage> {
    const { page, pageSize, operation, status, subjectId } = query
    const filters = [operation ?? null, status ?? null, subjectId ?? null]
    const [items, counts]: [unknown, unknown] = await Promise.all([
      this.db.query(
        `SELECT ${summary} ${source} ${filter}
        ORDER BY c.updated_at DESC,c.id DESC LIMIT $4 OFFSET $5`,
        [...filters, pageSize, (page - 1) * pageSize],
      ),
      this.db.query(
        `SELECT count(*)::int AS total FROM kf_workspace.agent_calls c ${filter}`,
        filters,
      ),
    ])
    return AgentCallPageSchema.parse({
      items: storedSummary.array().parse(items),
      total: z.array(z.object({ total: z.int() })).parse(counts)[0]?.total,
      page,
      pageSize,
    })
  }

  async detail(id: string): Promise<AgentCallDetail> {
    const rows: unknown = await this.db.query(
      `SELECT ${summary},c.attempts, COALESCE((
          SELECT jsonb_agg(f.details || jsonb_strip_nulls(jsonb_build_object(
            'kind',f.kind,'revision',f.revision,'artifactId',f.artifact_id,
            'createdAt',to_char(f.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
          )) ORDER BY f.created_at,f.id)
          FROM kf_workspace.agent_call_feedback f WHERE f.call_id=c.id
        ),'[]'::jsonb) AS feedback
        ${source} WHERE c.id=$1`,
      [id],
    )
    const row = storedSummary.array().parse(rows)[0]
    if (!row) throw BusinessException.notFound('Agent 调用', id)
    return AgentCallDetailSchema.parse(row)
  }
}
