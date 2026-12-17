/**
 * @file Agent 调用记录 PostgreSQL 集成测试
 * @description 仅显式启用且指定已迁移的专用测试库时执行，验证真实视图上的并发写入、唯一归因和企业隔离，清理本次生成的随机企业。
 */
import { randomUUID } from 'node:crypto'
import { AgentOperation } from '@knowframe/shared'
import { AgentTraceService } from '@common/agent-trace/agent-trace.service'
import { runCreatingWorkspace, runInWorkspace } from '@common/workspace/workspace-context'
import { WorkspaceDataSource } from '@common/workspace/workspace-data-source'
import { loadEnv } from '@configs/env.config'
import { buildOrmOptions } from '@configs/orm.config'
import { AgentCallService } from '../agent-call.service'

const integration = process.env.RUN_AGENT_TRACE_POSTGRES === '1' ? it : it.skip
integration(
  '重试乱序结束、重复反馈、多批写入不完整和跨企业查询',
  async () => {
    const env = loadEnv()
    if (!/^kf_trace_check_[a-z0-9_]+$/.test(env.DB_DATABASE))
      throw new Error('需指定 kf_trace_check_ 前缀的隔离测试库')
    const db = await new WorkspaceDataSource({
      ...buildOrmOptions(env),
      entities: [],
      migrations: [],
    }).initialize()
    const trace = new AgentTraceService(db)
    const calls = new AgentCallService(db)
    const a = randomUUID()
    const b = randomUUID()
    const operation = AgentOperation.DRAFT_VIDEO_SCRIPT
    const subjectId = randomUUID()
    const key = subjectId + '-script-1'
    const invocation = {
      operation,
      engine: 'mock',
      provider: 'mock',
      input: { idempotencyKey: key, prompt: 'private prompt' },
    }
    const page = { subjectId, page: 1, pageSize: 5 }
    const artifactId = randomUUID()
    try {
      for (const id of [a, b])
        await runCreatingWorkspace(() =>
          db.query(
            `INSERT INTO kf_workspace.enterprise_profiles(id,website,website_host,status) VALUES ($1,$2,$3,'completed')`,
            [id, 'https://' + id + '.invalid', id + '.invalid'],
          ),
        )
      const callId = await runInWorkspace(a, async () => {
        let release!: () => void
        let signal!: () => void
        const started = new Promise<void>(resolve => (signal = resolve))
        const slow = trace.run(
          invocation,
          () =>
            new Promise<void>((_, reject) => {
              release = () => reject(new Error('stale'))
              signal()
            }),
        )
        await started
        await trace.run(invocation, async () => ({ answer: 'private result' }))
        release()
        await expect(slow).rejects.toThrow('stale')
        const rows = await calls.list({ ...page, operation, status: 'succeeded' })
        expect(rows.total).toBe(1)
        const id = rows.items[0]!.id
        const target = { operation, key }
        const event = { kind: 'output' as const, eventKey: 'output', revision: 1 }
        await Promise.all([trace.feedback(target, event), trace.feedback(target, event)])
        await trace.feedback(
          { operation, subjectId, revision: 1 },
          { kind: 'compose', eventKey: 'compose', artifactId },
        )
        await trace.feedback(
          { operation, artifactId },
          { kind: 'rating', eventKey: 'rating', score: 4, artifactId },
        )
        const detail = await calls.detail(id)
        expect(detail.attempts.map(x => x.status)).toEqual(['failed', 'succeeded'])
        expect(detail.feedbackCount).toBe(3)
        expect(detail.feedback.map(f => f.revision)).toEqual([1, 1, 1])
        expect(JSON.stringify(detail)).not.toContain('private')
        await trace.feedback(target, {
          ...event,
          revision: 2,
          eventKey: 'batch',
          metrics: { batchCount: 2 },
        })
        await trace.feedback(
          { operation, subjectId, revision: 2 },
          { kind: 'review', eventKey: 'partial', score: 11 },
        )
        const other = key + '-chapter-1'
        await trace.run({ ...invocation, input: { idempotencyKey: other } }, async () => 1)
        expect((await calls.list(page)).items[0]?.parentId).toBe(id)
        await trace.feedback({ operation, key: other }, event)
        await trace.feedback(
          { operation, subjectId, revision: 1 },
          { kind: 'review', eventKey: 'ambiguous', score: 22 },
        )
        expect((await calls.detail(id)).feedbackCount).toBe(4)
        return id
      })
      await runInWorkspace(b, async () => {
        expect((await calls.list(page)).total).toBe(0)
        await expect(calls.detail(callId)).rejects.toMatchObject({ status: 404 })
        await trace.run(invocation, async () => 1)
        await trace.feedback(
          { operation, artifactId },
          { kind: 'rating', eventKey: 'cross', score: 1 },
        )
        expect((await calls.list(page)).items[0]?.attemptCount).toBe(1)
      })
      expect((await calls.list(page)).total).toBe(0)
      await runInWorkspace(a, async () =>
        expect((await calls.detail(callId)).feedbackCount).toBe(4),
      )
    } finally {
      try {
        for (const id of [a, b])
          await runInWorkspace(id, async () => {
            await db.query('DELETE FROM kf_workspace.agent_calls WHERE subject_id=$1', [subjectId])
            await db.query('DELETE FROM kf_workspace.enterprise_profiles WHERE id=$1', [id])
          })
      } finally {
        await db.destroy()
      }
    }
  },
  30000,
)
