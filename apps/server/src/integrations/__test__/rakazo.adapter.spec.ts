/**
 * @file Rakazo bot 校验适配器测试
 * @description 用替身 fetch 模拟 Rakazo bot API，验证评分提示词、任务创建与轮询、追问补发、JSON 评分表的提取与维度校验、错误的可重试判定、整体超时、同一幂等键的任务复用与评分表口令核对；同时验证 mock 校验适配器的确定性。
 */
import { Logger } from '@nestjs/common'
import { SCORECARD_DIMENSIONS, ScorecardSchema, ScorecardSubject } from '@knowframe/shared'
import { IntegrationError } from '../integration.error'
import { MockReviewerAdapter } from '../reviewer/adapters/mock.adapter'
import {
  RakazoReviewerAdapter,
  extractLastJsonObject,
  parseRetryAfter,
  reviewTokenOf,
  type RakazoReviewerAdapterOptions,
} from '../reviewer/adapters/rakazo.adapter'
import type { ReviewInput } from '../reviewer/reviewer.port'

interface RecordedCall {
  method: string
  path: string
  headers: Record<string, string>
  body: unknown
}

const SUBJECT = ScorecardSubject.INTEL_COLLECTION
const DIMENSIONS = SCORECARD_DIMENSIONS[SUBJECT]

const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })

const task = (status: string, extra: Record<string, unknown> = {}) => ({
  id: 'task-1',
  object: 'task',
  bot_id: 'bot-1',
  status,
  output: '',
  question: null,
  error: null,
  ...extra,
})

const botCard = (overrides: Record<string, unknown> = {}) => ({
  verdict: 'pass',
  score: 82,
  dimensions: DIMENSIONS.map(d => ({ key: d.key, score: 8, comment: `${d.label}良好` })),
  issues: [{ type: '来源失效', severity: 'low', description: '第 2 条链接打不开', ref: 2 }],
  summary: '整体合格',
  ...overrides,
})

const createAdapter = (overrides: Partial<RakazoReviewerAdapterOptions> = {}) =>
  new RakazoReviewerAdapter({
    url: 'https://rakazo.local/',
    apiKey: 'rk-secret',
    bots: {
      [ScorecardSubject.INTEL_COLLECTION]: 'KnowFrame 情报校验',
      [ScorecardSubject.INTEL_SOCIAL]: 'KnowFrame 情报校验',
      [ScorecardSubject.VIDEO_ANALYSIS]: 'KnowFrame 视频分析校验',
      [ScorecardSubject.VIDEO_SCRIPT]: 'KnowFrame 视频生成校验',
    },
    requestTimeoutMs: 1_000,
    pollIntervalMs: 1,
    ...overrides,
  })

const reviewInput = (overrides: Partial<ReviewInput> = {}): ReviewInput => ({
  idempotencyKey: 'collection-1-review-1',
  subject: SUBJECT,
  material: '## 资料 1\n内容',
  dimensions: DIMENSIONS,
  timeoutMs: 5_000,
  ...overrides,
})

async function captureError(promise: Promise<unknown>): Promise<IntegrationError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  )
  if (!(error instanceof IntegrationError)) {
    throw new Error(`期望 IntegrationError，实际为 ${String(error)}`)
  }
  return error
}

describe('RakazoReviewerAdapter', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>
  let calls: RecordedCall[]

  /** 按“方法 路径”依次返回响应，用完后重复最后一个 */
  const route = (handlers: Record<string, Array<() => Response>>): void => {
    const counters = new Map<string, number>()
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input))
      const call: RecordedCall = {
        method: init?.method ?? 'GET',
        path: url.pathname,
        headers: { ...(init?.headers as Record<string, string>) },
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      }
      calls.push(call)
      const key = `${call.method} ${call.path}`
      const list = handlers[key]
      if (!list) throw new Error(`未预期的请求 ${key}`)
      const index = counters.get(key) ?? 0
      counters.set(key, index + 1)
      return list[Math.min(index, list.length - 1)]!()
    })
  }

  beforeEach(() => {
    calls = []
    fetchMock = jest.spyOn(globalThis, 'fetch')
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined)
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('创建任务并轮询到完成，生成带维度名称的评分表', async () => {
    route({
      'POST /api/v1/tasks': [() => json(task('working'))],
      'GET /api/v1/tasks/task-1': [
        () => json(task('working')),
        () => json(task('completed', { output: JSON.stringify(botCard()) })),
      ],
    })
    const adapter = createAdapter()

    const { scorecard } = await adapter.review(reviewInput({ guidance: '逐条说明补充建议' }))

    expect(ScorecardSchema.parse(scorecard)).toEqual(scorecard)
    expect(scorecard).toMatchObject({
      subject: SUBJECT,
      verdict: 'pass',
      score: 82,
      summary: '整体合格',
      reviewer: { id: 'KnowFrame 情报校验', label: 'Rakazo · KnowFrame 情报校验' },
    })
    expect(scorecard.dimensions.map(d => [d.key, d.label])).toEqual(
      DIMENSIONS.map(d => [d.key, d.label]),
    )
    expect(scorecard.issues[0]!.ref).toBe('2')
    expect(calls.every(c => c.headers.Authorization === 'Bearer rk-secret')).toBe(true)
    const body = calls[0]!.body as { bot: string; input: string }
    expect(body.bot).toBe('KnowFrame 情报校验')
    expect(body.input).toContain('## 资料 1')
    expect(body.input.split('\n<待审材料>\n')[0]).toContain('逐条说明补充建议')
    expect(body.input.split('\n<待审材料>\n')[1]).toContain('## 资料 1')
    expect(body.input).toContain('"relevance"')
    expect(body).not.toHaveProperty('callback_url')
  })

  it('从说明文字与 ```json 代码块中提取最后一个 JSON 对象，分数四舍五入', async () => {
    const output = [
      '先给一个草稿：{"verdict":"fail"}',
      '```json',
      JSON.stringify(botCard({ score: 79.6 }), null, 2),
      '```',
      '以上为最终评分。',
    ].join('\n')
    route({ 'POST /api/v1/tasks': [() => json(task('completed', { output }))] })
    const { scorecard } = await createAdapter().review(reviewInput())
    expect(scorecard.verdict).toBe('pass')
    expect(scorecard.score).toBe(80)
  })

  it.each([
    ['缺少维度', botCard({ dimensions: botCard().dimensions.slice(1) })],
    [
      '多余维度',
      botCard({ dimensions: [...botCard().dimensions, { key: 'x', score: 1, comment: '' }] }),
    ],
    [
      '重复维度',
      botCard({ dimensions: [...botCard().dimensions.slice(1), botCard().dimensions[1]] }),
    ],
  ])('%s 时不可重试', async (_name, card) => {
    route({
      'POST /api/v1/tasks': [() => json(task('completed', { output: JSON.stringify(card) }))],
    })
    const error = await captureError(createAdapter().review(reviewInput()))
    expect(error.retryable).toBe(false)
    expect(error.message).toContain('评分维度不符')
  })

  it.each([
    ['没有 JSON', '我觉得还不错', '没有 JSON'],
    ['结论非法', JSON.stringify(botCard({ verdict: 'ok' })), '评分表不符合要求'],
  ])('%s 时不可重试', async (_name, output, message) => {
    route({ 'POST /api/v1/tasks': [() => json(task('completed', { output }))] })
    const error = await captureError(createAdapter().review(reviewInput()))
    expect(error.retryable).toBe(false)
    expect(error.message).toContain(message)
  })

  it('bot 追问时补发一次说明并跟随返回的任务 id', async () => {
    route({
      'POST /api/v1/tasks': [() => json(task('needs_input', { question: '要看哪一条？' }))],
      'POST /api/v1/tasks/task-1/messages': [() => json(task('working', { id: 'task-2' }))],
      'GET /api/v1/tasks/task-2': [
        () => json(task('completed', { id: 'task-2', output: JSON.stringify(botCard()) })),
      ],
    })
    const { scorecard } = await createAdapter().review(reviewInput())
    expect(scorecard.score).toBe(82)
    const message = calls.find(c => c.path.endsWith('/messages'))!
    expect(String((message.body as { input: string }).input)).toContain('不要提问')
  })

  it('第二次追问时不可重试，并带上 bot 的问题', async () => {
    route({
      'POST /api/v1/tasks': [() => json(task('needs_input', { question: '第一问' }))],
      'POST /api/v1/tasks/task-1/messages': [() => json(task('working'))],
      'GET /api/v1/tasks/task-1': [() => json(task('needs_input', { question: '还是要问' }))],
    })
    const error = await captureError(createAdapter().review(reviewInput()))
    expect(error.retryable).toBe(false)
    expect(error.message).toContain('还是要问')
    expect(calls.filter(c => c.path.endsWith('/messages'))).toHaveLength(1)
  })

  it('任务失败可重试并带上错误；取消不可重试', async () => {
    route({ 'POST /api/v1/tasks': [() => json(task('failed', { error: 'model overloaded' }))] })
    const failed = await captureError(createAdapter().review(reviewInput()))
    expect(failed.retryable).toBe(true)
    expect(failed.message).toContain('model overloaded')

    route({ 'POST /api/v1/tasks': [() => json(task('cancelled'))] })
    expect((await captureError(createAdapter().review(reviewInput()))).retryable).toBe(false)
  })

  it.each([
    [404, { error: 'not found' }],
    [400, { error: 'Unknown bot' }],
  ])('创建任务 HTTP %i 提示先创建 bot', async (status, body) => {
    route({ 'POST /api/v1/tasks': [() => json(body, status)] })
    const error = await captureError(createAdapter().review(reviewInput()))
    expect(error.retryable).toBe(false)
    expect(error.message).toContain('Rakazo 中没有 bot「KnowFrame 情报校验」，请先创建')
  })

  it.each([401, 403])('HTTP %i 不可重试并提示检查 API Key，且不泄露 key', async status => {
    route({ 'POST /api/v1/tasks': [() => json({ error: 'unauthorized' }, status)] })
    const error = await captureError(createAdapter().review(reviewInput()))
    expect(error.retryable).toBe(false)
    expect(error.message).toContain('RAKAZO_API_KEY')
    expect(error.message).not.toContain('rk-secret')
  })

  it.each([429, 500, 503, 408])('创建任务 HTTP %i 可重试', async status => {
    route({ 'POST /api/v1/tasks': [() => json({ error: 'busy' }, status, { 'Retry-After': '3' })] })
    expect((await captureError(createAdapter().review(reviewInput()))).retryable).toBe(true)
  })

  it('网络错误可重试', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    expect((await captureError(createAdapter().review(reviewInput()))).retryable).toBe(true)
  })

  it('轮询时被限流按 Retry-After 等待后继续', async () => {
    route({
      'POST /api/v1/tasks': [() => json(task('working'))],
      'GET /api/v1/tasks/task-1': [
        () => json({ error: 'rate limited' }, 429, { 'Retry-After': '0' }),
        () => json(task('completed', { output: JSON.stringify(botCard()) })),
      ],
    })
    const { scorecard } = await createAdapter().review(reviewInput())
    expect(scorecard.verdict).toBe('pass')
  })

  it('超过整体超时可重试，重试时复用同一个任务', async () => {
    const adapter = createAdapter({ pollIntervalMs: 5 })
    route({
      'POST /api/v1/tasks': [() => json(task('working'))],
      'GET /api/v1/tasks/task-1': [() => json(task('working'))],
    })
    const error = await captureError(adapter.review(reviewInput({ timeoutMs: 20 })))
    expect(error.retryable).toBe(true)
    expect(error.message).toContain('超时')

    calls = []
    route({
      'GET /api/v1/tasks/task-1': [
        () => json(task('completed', { output: JSON.stringify(botCard()) })),
      ],
    })
    const { scorecard } = await adapter.review(reviewInput())
    expect(scorecard.score).toBe(82)
    expect(calls.map(c => `${c.method} ${c.path}`)).toEqual(['GET /api/v1/tasks/task-1'])
  })

  it('同一幂等键的重复调用复用已完成的任务；不同键创建新任务', async () => {
    const adapter = createAdapter()
    route({
      'POST /api/v1/tasks': [() => json(task('completed', { output: JSON.stringify(botCard()) }))],
      'GET /api/v1/tasks/task-1': [
        () => json(task('completed', { output: JSON.stringify(botCard()) })),
      ],
    })
    await adapter.review(reviewInput())
    await adapter.review(reviewInput())
    await adapter.review(reviewInput({ idempotencyKey: 'other' }))
    expect(calls.map(c => `${c.method} ${c.path}`)).toEqual([
      'POST /api/v1/tasks',
      'GET /api/v1/tasks/task-1',
      'POST /api/v1/tasks',
    ])
  })

  it('并发的同键调用只创建一个任务', async () => {
    const adapter = createAdapter()
    route({
      'POST /api/v1/tasks': [() => json(task('completed', { output: JSON.stringify(botCard()) }))],
    })
    await Promise.all([adapter.review(reviewInput()), adapter.review(reviewInput())])
    expect(calls).toHaveLength(1)
  })

  it('记录的任务已不存在时重新创建', async () => {
    const adapter = createAdapter()
    route({
      'POST /api/v1/tasks': [() => json(task('working'))],
      'GET /api/v1/tasks/task-1': [() => json(task('working'))],
    })
    await captureError(adapter.review(reviewInput({ timeoutMs: 1 })))
    calls = []
    route({
      'GET /api/v1/tasks/task-1': [() => json({}, 404)],
      'POST /api/v1/tasks': [() => json(task('completed', { output: JSON.stringify(botCard()) }))],
    })
    await adapter.review(reviewInput())
    expect(calls.map(c => `${c.method} ${c.path}`)).toEqual([
      'GET /api/v1/tasks/task-1',
      'POST /api/v1/tasks',
    ])
  })

  it('提示词带由幂等键派生的校验口令，回传一致时接受', async () => {
    const token = reviewTokenOf('collection-1-review-1')
    route({
      'POST /api/v1/tasks': [
        () => json(task('completed', { output: JSON.stringify(botCard({ reviewToken: token })) })),
      ],
    })
    const { scorecard } = await createAdapter().review(reviewInput())
    expect(scorecard.score).toBe(82)
    expect((calls[0]!.body as { input: string }).input).toContain(`"${token}"`)
    expect(reviewTokenOf('other')).not.toBe(token)
  })

  it('回传其他材料的口令时丢弃结果并重建任务', async () => {
    const token = reviewTokenOf('collection-1-review-1')
    route({
      'POST /api/v1/tasks': [
        () =>
          json(
            task('completed', {
              output: JSON.stringify(botCard({ reviewToken: reviewTokenOf('other'), score: 10 })),
            }),
          ),
        () =>
          json(
            task('completed', {
              id: 'task-2',
              output: JSON.stringify(botCard({ reviewToken: token })),
            }),
          ),
      ],
    })
    const { scorecard } = await createAdapter().review(reviewInput())
    expect(scorecard.score).toBe(82)
    expect(calls.map(c => `${c.method} ${c.path}`)).toEqual([
      'POST /api/v1/tasks',
      'POST /api/v1/tasks',
    ])
  })

  it('重建后口令仍不一致时可重试，且不再复用错误的任务', async () => {
    const adapter = createAdapter()
    const wrong = JSON.stringify(botCard({ reviewToken: reviewTokenOf('other') }))
    route({ 'POST /api/v1/tasks': [() => json(task('completed', { output: wrong }))] })
    const error = await captureError(adapter.review(reviewInput()))
    expect(error.retryable).toBe(true)
    expect(error.message).toContain('其他校验材料')
    expect(calls).toHaveLength(2)

    calls = []
    route({
      'POST /api/v1/tasks': [() => json(task('completed', { output: JSON.stringify(botCard()) }))],
    })
    await adapter.review(reviewInput())
    expect(calls.map(c => `${c.method} ${c.path}`)).toEqual(['POST /api/v1/tasks'])
  })

  it('listBots 解析 /models 返回的 bot 列表', async () => {
    route({
      'GET /api/v1/models': [
        () =>
          json({
            object: 'list',
            data: [{ id: 'b1', name: 'Chief', object: 'model' }, { id: 'b2' }],
          }),
      ],
    })
    expect(await createAdapter().listBots()).toEqual([
      { id: 'b1', name: 'Chief' },
      { id: 'b2', name: null },
    ])
  })

  it('reviewerOf 返回配置的 bot', () => {
    expect(createAdapter().reviewerOf(ScorecardSubject.VIDEO_SCRIPT)).toEqual({
      id: 'KnowFrame 视频生成校验',
      label: 'Rakazo · KnowFrame 视频生成校验',
    })
  })
})

describe('extractLastJsonObject', () => {
  it('返回最后一个顶层对象，忽略字符串中的括号', () => {
    expect(extractLastJsonObject('a {"x":1} b {"y":"}{","z":{"n":2}} c')).toEqual({
      y: '}{',
      z: { n: 2 },
    })
  })

  it('没有合法对象时返回 null', () => {
    expect(extractLastJsonObject('{not json} [1,2]')).toBeNull()
  })
})

describe('parseRetryAfter', () => {
  it('解析秒数与 HTTP 日期', () => {
    expect(parseRetryAfter('2')).toBe(2_000)
    expect(parseRetryAfter(new Date(10_000).toUTCString(), 4_000)).toBe(6_000)
    expect(parseRetryAfter(null)).toBeNull()
    expect(parseRetryAfter('soon')).toBeNull()
  })
})

describe('MockReviewerAdapter', () => {
  it('相同材料得到相同的评分表，且符合 shared schema 与给定维度', async () => {
    const reviewer = new MockReviewerAdapter()
    const a = await reviewer.review(reviewInput())
    const b = await reviewer.review(reviewInput())
    expect(a).toEqual(b)
    expect(ScorecardSchema.parse(a.scorecard)).toEqual(a.scorecard)
    expect(a.scorecard.dimensions.map(d => d.key)).toEqual(DIMENSIONS.map(d => d.key))
    expect(a.scorecard.reviewer).toEqual(reviewer.reviewerOf(SUBJECT))
  })
})
