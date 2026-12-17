/**
 * @file Agent 记录服务测试
 * @description 验证调用透传、异常分类、隔离、摘要归一化、Mastra 复用与写入失败降级，不请求真实服务。
 */
import { randomUUID } from 'node:crypto'
import { Logger } from '@nestjs/common'
import { AgentOperation } from '@knowframe/shared'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { IntegrationError } from '@integrations/integration.error'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { traceAgent } from '@integrations/agent/trace-agent'
import { AgentTraceService } from '../agent-trace.service'
import { beginAttempt, digest, markAgentRun } from '../agent-attempt'

const workspace = randomUUID()
const subject = randomUUID()
const key = subject + '-script-3'
const invocation = {
  operation: AgentOperation.DRAFT_VIDEO_SCRIPT,
  provider: 'mock',
  engine: 'mock',
  input: {
    idempotencyKey: key,
    prompt: 'sensitive',
    timeoutMs: 500,
    trace: { subjectId: subject, revision: 2, references: [{ entryId: randomUUID(), version: 1 }] },
  },
}
function setup() {
  const query = jest
    .fn()
    .mockResolvedValue([])
    .mockResolvedValueOnce([{ id: randomUUID(), attempt: 2 }])
  const service = new AgentTraceService({
    transaction: (
      work: (db: {
        query: (sql: string, values: unknown[]) => Promise<unknown>
      }) => Promise<unknown>,
    ) =>
      work({
        query: (sql, values) =>
          sql.startsWith('SET LOCAL') ? Promise.resolve() : query(sql, values),
      }),
  } as never)
  return { query, service }
}
describe('AgentTraceService', () => {
  afterEach(() => jest.restoreAllMocks())
  it('等待连接超时放行业务，过期事务拿到连接后不再补写', async () => {
    jest.useFakeTimers()
    try {
      jest.spyOn(Logger.prototype, 'warn').mockImplementation()
      const query = jest.fn()
      let acquire!: () => Promise<unknown>
      const service = new AgentTraceService({
        transaction: (work: (db: { query: typeof query }) => Promise<unknown>) =>
          new Promise(resolve => {
            acquire = async () => resolve(await work({ query }))
          }),
      } as never)
      const business = jest.fn().mockResolvedValue(42)
      const pending = runInWorkspace(workspace, () => service.run(invocation, business))
      await jest.advanceTimersByTimeAsync(1600)
      await expect(pending).resolves.toBe(42)
      await acquire()
      expect(business).toHaveBeenCalledTimes(1)
      expect(query).not.toHaveBeenCalled()
    } finally {
      jest.useRealTimers()
    }
  })
  it('上下文缺失时透传业务但不写入全局数据', async () => {
    const { query, service } = setup()
    await expect(service.run(invocation, async () => 7)).resolves.toBe(7)
    await service.feedback({ operation: 'collectIntel', key }, { kind: 'output', eventKey: 'done' })
    expect(query).not.toHaveBeenCalled()
  })
  it('摘要忽略键顺序、超时和跟踪字段，识别章节和纠错重试的父键', () => {
    const withPayload = (payload: Record<string, number>, timeoutMs: number) => {
      const input = { ...invocation.input, payload, timeoutMs }
      return beginAttempt({ ...invocation, input }).attempt.inputHash
    }
    expect(withPayload({ a: 1, b: 2 }, 10)).toBe(withPayload({ b: 2, a: 1 }, 20))
    expect(withPayload({ a: 1 }, 10)).not.toBe(withPayload({ a: 2 }, 10))
    const chapter = key + '-chapter-3'
    const parent = (idempotencyKey: string) =>
      beginAttempt({ ...invocation, input: { ...invocation.input, idempotencyKey } }).parentKeyHash
    expect(parent(chapter)).toBe(digest(key))
    expect(parent(chapter + '-retry')).toBe(digest(chapter))
    expect(parent(key + '-step-2')).toBe(digest(key + '-step-1'))
  })
  it('接入能力均有装饰，保留原结果和引用，复用证据只落入本次尝试', async () => {
    const { query, service } = setup()
    const source = new MockAgentAdapter()
    const output = { draft: { internal: 'private output' }, durationMs: 9, engine: 'mock' }
    const method = jest.spyOn(source, 'draftVideoScript').mockImplementation(async () => {
      markAgentRun(key, true)
      return output
    })
    const port = traceAgent(source, service)
    for (const name of Object.values(AgentOperation)) expect(typeof port[name]).toBe('function')
    const result = await runInWorkspace(workspace, () =>
      port.draftVideoScript({ ...invocation.input, outputSchema: {} }),
    )
    expect(result).toBe(output)
    expect(method).toHaveBeenCalledTimes(1)
    expect(query).toHaveBeenCalledTimes(2)
    expect(JSON.parse(query.mock.calls[0][1][5])).toMatchObject({
      revision: 2,
      references: invocation.input.trace.references,
    })
    expect(query.mock.calls[1][1][1]).toBe(1)
    expect(JSON.parse(query.mock.calls[1][1][2])).toMatchObject({
      durationMs: expect.any(Number),
      finishedAt: expect.any(String),
      status: 'succeeded',
      reused: true,
      runHash: digest(key),
    })
    expect(JSON.stringify(query.mock.calls)).not.toMatch(/sensitive|private output|-script-3/)
  })
  it('保留原异常与可重试信息，不存异常文本', async () => {
    const { query, service } = setup()
    const exception = new IntegrationError('mock', 'timeout secret', true)
    await expect(
      runInWorkspace(workspace, () =>
        service.run(invocation, async () => {
          throw exception
        }),
      ),
    ).rejects.toBe(exception)
    expect(JSON.parse(query.mock.calls[1][1][2])).toMatchObject({
      status: 'failed',
      errorKind: 'timeout',
      retryable: true,
      reused: null,
    })
    expect(JSON.stringify(query.mock.calls)).not.toContain('secret')
  })
  it.each(['start', 'finish', 'feedback'])(
    '记录 %s 失败不会重新执行或改变业务结果',
    async phase => {
      const { query, service } = setup()
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation()
      const execute = jest.fn().mockResolvedValue('ok')
      if (phase === 'start') query.mockReset()
      query.mockRejectedValue(new Error('secret db'))
      await runInWorkspace(workspace, async () => {
        if (phase === 'feedback') {
          query.mockReset().mockRejectedValue(new Error('secret db'))
          await service.feedback(
            { operation: 'collectIntel', key },
            { kind: 'output', eventKey: 'private event' },
          )
        } else {
          await expect(service.run(invocation, execute)).resolves.toBe('ok')
          expect(execute).toHaveBeenCalledTimes(1)
        }
      })
      expect(warn).toHaveBeenCalledWith(expect.objectContaining({ phase }))
      expect(JSON.stringify(warn.mock.calls)).not.toContain('secret db')
    },
  )
})
