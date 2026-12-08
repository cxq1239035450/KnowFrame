/**
 * @file Mastra Agent 适配器测试
 * @description 用替身 fetch 模拟 Mastra workflow HTTP API，验证幂等的创建/启动/轮询流程、运行复用、错误的可重试判定、超时取消、按能力选择 agy / codex 引擎，以及脚本、画面代码、情报采集、视频分析、入库评估各类调用的输入组装与结果解析。
 */
import { existsSync } from 'fs'
import { mkdtemp, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { Logger } from '@nestjs/common'
import {
  MastraAgentAdapter,
  parseAgyJsonOutput,
  parseCodexJsonOutput,
  sampleEvenly,
  type MastraAgentAdapterOptions,
} from '../agent/adapters/mastra.adapter'
import { IntegrationError } from '../integration.error'

interface RecordedCall {
  method: string
  path: string
  headers: Record<string, string>
  body: unknown
}
type Handler = (call: RecordedCall) => Response | Promise<Response>

const BASE = '/api/workflows/agy-task'
const RUN_ID = 'task-1-script-1'

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const agyResult = (envelope: unknown) => ({
  status: 'success',
  result: { output: JSON.stringify(envelope), engine: 'agy', durationMs: 1200 },
})

const draft = { title: '标题', shots: [] }

const AGY_ENGINES: MastraAgentAdapterOptions['engines'] = {
  'video-script': 'agy',
  'video-composition': 'agy',
  'intel-collect': 'agy',
  'video-analysis': 'agy',
  'knowledge-assess': 'agy',
  'intel-social': 'agy',
  'audience-persona': 'agy',
  'intel-social-summary': 'agy',
  'assistant-chat': 'agy',
}

const createAdapter = (overrides: Partial<MastraAgentAdapterOptions> = {}) =>
  new MastraAgentAdapter({
    apiUrl: 'http://mastra.local:4111/',
    workflows: { agy: 'agy-task', codex: 'codex-task' },
    defaultEngine: 'agy',
    engines: AGY_ENGINES,
    requestTimeoutMs: 1_000,
    pollIntervalMs: 1,
    timeoutGraceMs: 0,
    ...overrides,
  })

const scriptInput = (overrides: Record<string, unknown> = {}) => ({
  idempotencyKey: RUN_ID,
  prompt: '写一个 3 秒的脚本',
  outputSchema: { type: 'object' },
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

/** 依次返回给定的运行状态，用完后重复最后一个；返回副本，因为 Response 的 body 只能读取一次 */
function runStates(...states: Response[]): () => Response {
  let index = 0
  return () => {
    const state = states[Math.min(index, states.length - 1)]!
    index += 1
    return state.clone()
  }
}

describe('MastraAgentAdapter', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>
  let calls: RecordedCall[]

  const route = (handlers: {
    get: () => Response
    create?: Handler
    start?: Handler
    cancel?: Handler
  }): void => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input))
      const call: RecordedCall = {
        method: init?.method ?? 'GET',
        path: `${url.pathname}${url.search}`,
        headers: { ...(init?.headers as Record<string, string>) },
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      }
      calls.push(call)
      if (call.method === 'GET') return handlers.get()
      if (url.pathname.endsWith('/create-run'))
        return (handlers.create ?? (() => json({ runId: 'x' })))(call)
      if (url.pathname.endsWith('/start'))
        return (handlers.start ?? (() => json({ message: 'started' })))(call)
      if (url.pathname.endsWith('/cancel'))
        return (handlers.cancel ?? (() => json({ message: 'canceled' })))(call)
      throw new Error(`未预期的请求 ${call.method} ${call.path}`)
    })
  }

  const startBody = (): { inputData: Record<string, unknown> } => {
    const start = calls.find(c => c.path.startsWith(`${BASE}/start`))
    if (!start) throw new Error('没有调用 start')
    return start.body as { inputData: Record<string, unknown> }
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

  it('运行不存在时依次 create-run、start 并轮询到成功，带上鉴权头', async () => {
    route({
      get: runStates(
        json({ message: 'not found' }, 404),
        json({ status: 'running' }),
        json(agyResult({ status: 'SUCCESS', structured_output: draft })),
      ),
    })

    const result = await createAdapter({ apiKey: 'mk-test' }).draftVideoScript(scriptInput())

    expect(result).toEqual({ draft, engine: 'agy', durationMs: 1200 })
    expect(calls.map(c => `${c.method} ${c.path}`)).toEqual([
      `GET ${BASE}/runs/${RUN_ID}?fields=result,error`,
      `POST ${BASE}/create-run?runId=${RUN_ID}`,
      `POST ${BASE}/start?runId=${RUN_ID}`,
      `GET ${BASE}/runs/${RUN_ID}?fields=result,error`,
      `GET ${BASE}/runs/${RUN_ID}?fields=result,error`,
    ])
    expect(calls.every(c => c.headers.Authorization === 'Bearer mk-test')).toBe(true)
    expect(calls[1]!.body).toEqual({})
    expect(startBody().inputData).toEqual({
      task: '写一个 3 秒的脚本',
      timeoutMs: 5_000,
      outputFormat: 'json',
      jsonSchema: { type: 'object' },
    })
  })

  it('未配置 API Key 时不发送鉴权头', async () => {
    route({ get: () => json(agyResult({ structured_output: draft })) })
    await createAdapter().draftVideoScript(scriptInput())
    expect(calls[0]!.headers).not.toHaveProperty('Authorization')
  })

  it('已成功的运行直接复用结果，不再创建', async () => {
    route({ get: () => json(agyResult({ status: 'SUCCESS', structured_output: draft })) })
    const result = await createAdapter().draftVideoScript(scriptInput())
    expect(result.draft).toEqual(draft)
    expect(calls).toHaveLength(1)
  })

  it('进行中的运行继续轮询，不重新创建', async () => {
    route({
      get: runStates(json({ status: 'running' }), json(agyResult({ structured_output: draft }))),
    })
    await createAdapter().draftVideoScript(scriptInput())
    expect(calls.map(c => c.method)).toEqual(['GET', 'GET'])
  })

  it('已创建但未启动（pending）的运行补发 start，不重新创建', async () => {
    route({
      get: runStates(json({ status: 'pending' }), json(agyResult({ structured_output: draft }))),
    })
    await createAdapter().draftVideoScript(scriptInput())
    expect(calls.map(c => `${c.method} ${c.path.split('?')[0]}`)).toEqual([
      `GET ${BASE}/runs/${RUN_ID}`,
      `POST ${BASE}/start`,
      `GET ${BASE}/runs/${RUN_ID}`,
    ])
  })

  it.each(['failed', 'canceled', 'tripwire', 'bailed', 'suspended'])(
    '运行状态 %s 不可重试，并带上错误信息',
    async status => {
      route({ get: () => json({ status, error: { message: 'agy 退出码 1' } }) })
      const error = await captureError(createAdapter().draftVideoScript(scriptInput()))
      expect(error.capability).toBe('agent')
      expect(error.retryable).toBe(false)
      expect(error.message).toContain(status)
      expect(error.message).toContain('agy 退出码 1')
    },
  )

  it('字符串形式的运行错误也会写入错误信息', async () => {
    route({ get: () => json({ status: 'failed', error: 'spawn agy ENOENT' }) })
    const error = await captureError(createAdapter().draftVideoScript(scriptInput()))
    expect(error.message).toContain('spawn agy ENOENT')
  })

  it.each([
    [500, true],
    [503, true],
    [429, true],
    [408, true],
    [400, false],
    [401, false],
  ])('HTTP %i 转为 IntegrationError，可重试=%s', async (status, retryable) => {
    route({ get: () => json({ error: 'boom' }, status) })
    const error = await captureError(createAdapter().draftVideoScript(scriptInput()))
    expect(error.retryable).toBe(retryable)
    expect(error.message).toContain(String(status))
  })

  it('网络错误与请求超时可重试', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    expect((await captureError(createAdapter().draftVideoScript(scriptInput()))).retryable).toBe(
      true,
    )

    fetchMock.mockRejectedValueOnce(
      new DOMException('The operation was aborted due to timeout', 'TimeoutError'),
    )
    const timeout = await captureError(createAdapter().draftVideoScript(scriptInput()))
    expect(timeout.retryable).toBe(true)
    expect(timeout.message).toContain('超时')
  })

  it('create-run 返回 404 说明 workflow 不存在，不可重试并提示检查配置', async () => {
    route({
      get: () => json({ error: 'Workflow not found' }, 404),
      create: () => json({ error: 'Workflow not found' }, 404),
    })
    const error = await captureError(createAdapter().draftVideoScript(scriptInput()))
    expect(error.retryable).toBe(false)
    expect(error.message).toContain('agy-task')
    expect(error.message).toContain('MASTRA_AGY_WORKFLOW_ID')
  })

  it('轮询中运行记录消失时可重试', async () => {
    route({ get: runStates(json({ status: 'running' }), json({}, 404)) })
    expect((await captureError(createAdapter().draftVideoScript(scriptInput()))).retryable).toBe(
      true,
    )
  })

  it('workflow 结果格式不符不可重试', async () => {
    route({ get: () => json({ status: 'success', result: { output: 1 } }) })
    expect((await captureError(createAdapter().draftVideoScript(scriptInput()))).retryable).toBe(
      false,
    )
  })

  it('超过整体超时后请求取消运行并抛出不可重试错误', async () => {
    route({ get: runStates(json({}, 404), json({ status: 'running' })) })
    const error = await captureError(
      createAdapter({ pollIntervalMs: 5 }).draftVideoScript(scriptInput({ timeoutMs: 30 })),
    )
    expect(error.retryable).toBe(false)
    expect(error.message).toContain('超时')
    expect(calls.some(c => c.method === 'POST' && c.path === `${BASE}/runs/${RUN_ID}/cancel`)).toBe(
      true,
    )
  })

  it('取消请求失败不影响超时错误的抛出', async () => {
    route({ get: () => json({ status: 'running' }), cancel: () => json({}, 500) })
    const error = await captureError(
      createAdapter({ pollIntervalMs: 5 }).draftVideoScript(scriptInput({ timeoutMs: 20 })),
    )
    expect(error.message).toContain('超时')
  })

  describe('draftVideoScript', () => {
    it('解析 response 中带 ```json 代码块的结果', async () => {
      const response = `\`\`\`json\n${JSON.stringify(draft)}\n\`\`\``
      route({ get: () => json(agyResult({ status: 'SUCCESS', response })) })
      expect((await createAdapter().draftVideoScript(scriptInput())).draft).toEqual(draft)
    })

    it('参考图片写入临时目录，提示词附带图片路径并授权该目录，结束后清理', async () => {
      let imageExistedAtStart = false
      route({
        get: runStates(json({}, 404), json(agyResult({ structured_output: draft }))),
        start: call => {
          const { inputData } = call.body as { inputData: { addDirs: string[]; task: string } }
          const imagePath = /参考图片（本机文件）：(.+)$/.exec(inputData.task)?.[1] ?? ''
          imageExistedAtStart = existsSync(imagePath)
          return json({ message: 'started' })
        },
      })

      await createAdapter().draftVideoScript(
        scriptInput({ image: { bytes: Buffer.from([1, 2, 3]), extension: 'png' } }),
      )

      const { inputData } = startBody()
      const dir = join(tmpdir(), 'knowframe-agent', RUN_ID)
      const imagePath = join(dir, 'input.png').replaceAll('\\', '/')
      expect(inputData.task).toBe(`写一个 3 秒的脚本\n参考图片（本机文件）：${imagePath}`)
      expect(inputData.addDirs).toEqual([dir])
      expect(imageExistedAtStart).toBe(true)
      expect(existsSync(dir)).toBe(false)
    })

    it('运行失败时同样清理临时目录', async () => {
      route({ get: runStates(json({}, 404), json({ status: 'failed', error: 'x' })) })
      await captureError(
        createAdapter().draftVideoScript(
          scriptInput({ image: { bytes: Buffer.from([1]), extension: 'jpg' } }),
        ),
      )
      expect(existsSync(join(tmpdir(), 'knowframe-agent', RUN_ID))).toBe(false)
    })
  })

  describe('authorVideoComposition', () => {
    let workspaceDir: string

    beforeEach(async () => {
      workspaceDir = await mkdtemp(join(tmpdir(), 'knowframe-author-'))
    })

    afterEach(async () => {
      await rm(workspaceDir, { recursive: true, force: true })
    })

    const authorInput = () => ({
      idempotencyKey: 'task-1-author-1',
      prompt: '编写 Video.tsx',
      workspaceDir,
      targetFile: join(workspaceDir, 'src', 'Video.tsx'),
      timeoutMs: 5_000,
    })

    it('以 accept-edits 模式在工作目录运行，目标文件存在时成功', async () => {
      route({
        get: runStates(json({}, 404), json(agyResult({ response: 'done' }))),
        start: async () => {
          await writeFile(join(workspaceDir, 'Video.tsx'), '')
          return json({ message: 'started' })
        },
      })

      await createAdapter().authorVideoComposition({
        ...authorInput(),
        targetFile: join(workspaceDir, 'Video.tsx'),
      })

      expect(startBody().inputData).toEqual({
        task: '编写 Video.tsx',
        timeoutMs: 5_000,
        mode: 'accept-edits',
        cwd: workspaceDir,
      })
      expect(calls[0]!.path).toContain('/runs/task-1-author-1?')
    })

    it('运行成功但没有写出目标文件时不可重试', async () => {
      route({ get: () => json(agyResult({ response: 'done' })) })
      const error = await captureError(createAdapter().authorVideoComposition(authorInput()))
      expect(error.retryable).toBe(false)
      expect(error.message).toContain('Video.tsx')
    })
  })

  describe('按能力选择引擎', () => {
    const CODEX_BASE = '/api/workflows/codex-task'

    it('engineOf 返回各能力的 CLI 与 workflow，engine 为默认引擎', () => {
      const adapter = createAdapter({
        engines: { ...AGY_ENGINES, 'video-analysis': 'codex' },
      })
      expect(adapter.engine).toEqual({ id: 'mastra', label: 'Mastra（agy-task → agy）' })
      expect(adapter.engineOf('video-analysis')).toEqual({
        id: 'codex',
        label: 'Mastra（codex-task → codex）',
      })
      expect(adapter.engineOf('video-script')).toEqual({
        id: 'agy',
        label: 'Mastra（agy-task → agy）',
      })
    })

    it('codex 能力调用 codex-task，参考图片通过 images 传入，并解析纯 JSON 输出', async () => {
      route({
        get: runStates(
          json({}, 404),
          json({
            status: 'success',
            result: { output: JSON.stringify(draft), engine: 'codex', durationMs: 10 },
          }),
        ),
      })
      const adapter = createAdapter({ engines: { ...AGY_ENGINES, 'video-script': 'codex' } })
      const result = await adapter.draftVideoScript(
        scriptInput({ image: { bytes: Buffer.from([1]), extension: 'png' } }),
      )
      expect(result).toEqual({ draft, engine: 'codex', durationMs: 10 })
      expect(calls.every(c => c.path.startsWith(CODEX_BASE))).toBe(true)
      const start = calls.find(c => c.path.startsWith(`${CODEX_BASE}/start`))
      const inputData = (start?.body as { inputData: Record<string, unknown> }).inputData
      const imagePath = join(tmpdir(), 'knowframe-agent', RUN_ID, 'input.png')
      expect(inputData.images).toEqual([imagePath])
      expect(inputData).not.toHaveProperty('addDirs')
      expect(String(inputData.task)).toContain(imagePath.replaceAll('\\', '/'))
    })

    it('codex workflow 不存在时提示检查 MASTRA_CODEX_WORKFLOW_ID', async () => {
      route({ get: () => json({}, 404), create: () => json({ error: 'not found' }, 404) })
      const adapter = createAdapter({ engines: { ...AGY_ENGINES, 'intel-collect': 'codex' } })
      const error = await captureError(
        adapter.collectIntel({ idempotencyKey: 'i-1', prompt: 'p', maxItems: 1, timeoutMs: 5_000 }),
      )
      expect(error.message).toContain('MASTRA_CODEX_WORKFLOW_ID')
    })
  })

  describe('collectIntel', () => {
    const intelInput = {
      idempotencyKey: 'intel-1',
      prompt: '采集智能手表',
      maxItems: 2,
      timeoutMs: 5_000,
    }
    const doc = (overrides: Record<string, unknown> = {}) => ({
      url: 'https://example.com/a',
      sourceName: '示例',
      title: '标题',
      content: '正文',
      sourceType: 'industry',
      publishedAt: '2026-01-02',
      ...overrides,
    })

    it('以只读模式开启联网搜索，丢弃不合格资料并截断到 maxItems', async () => {
      const documents = [
        doc({ url: 'ftp://example.com/x' }),
        doc(),
        doc({ url: 'https://example.com/b', publishedAt: 'unknown' }),
        doc({ url: 'https://example.com/c' }),
      ]
      route({
        get: runStates(json({}, 404), json(agyResult({ structured_output: { documents } }))),
      })

      const result = await createAdapter().collectIntel(intelInput)

      expect(result.documents).toEqual([
        { ...doc(), publishedAt: '2026-01-02T00:00:00.000Z' },
        { ...doc({ url: 'https://example.com/b' }), publishedAt: null },
      ])
      const { inputData } = startBody()
      expect(inputData).toMatchObject({ mode: 'plan', webSearch: true, outputFormat: 'json' })
      expect(String(inputData.task)).toContain('采集智能手表')
      expect(inputData.jsonSchema).toMatchObject({ properties: { documents: { maxItems: 2 } } })
    })

    it('没有资料时返回空列表', async () => {
      route({ get: () => json(agyResult({ structured_output: { documents: [] } })) })
      expect((await createAdapter().collectIntel(intelInput)).documents).toEqual([])
    })

    it('资料全部不合格时不可重试', async () => {
      route({
        get: () => json(agyResult({ structured_output: { documents: [doc({ url: 'nope' })] } })),
      })
      const error = await captureError(createAdapter().collectIntel(intelInput))
      expect(error.retryable).toBe(false)
      expect(error.message).toContain('全部不合格')
    })
  })

  describe('analyzeVideo', () => {
    const frames = [
      { bytes: Buffer.from([1]), extension: 'jpg' as const },
      { bytes: Buffer.from([2]), extension: 'jpg' as const },
    ]

    it('agy：关键帧写入临时目录并列在提示词中，授权该目录，结束后清理', async () => {
      const output = { summary: '分析' }
      let framesExisted = false
      route({
        get: runStates(json({}, 404), json(agyResult({ structured_output: output }))),
        start: () => {
          framesExisted = existsSync(join(tmpdir(), 'knowframe-agent', 'va-1', 'frame-02.jpg'))
          return json({ message: 'started' })
        },
      })
      const result = await createAdapter().analyzeVideo({
        idempotencyKey: 'va-1',
        prompt: '分析视频',
        outputSchema: { type: 'object' },
        frames,
        timeoutMs: 5_000,
      })
      expect(result.output).toEqual(output)
      const dir = join(tmpdir(), 'knowframe-agent', 'va-1')
      const { inputData } = startBody()
      expect(inputData).toMatchObject({ mode: 'plan', outputFormat: 'json', addDirs: [dir] })
      expect(inputData.task).toBe(
        [
          '分析视频',
          '关键帧（本机文件，按时间顺序）：',
          `1. ${join(dir, 'frame-01.jpg').replaceAll('\\', '/')}`,
          `2. ${join(dir, 'frame-02.jpg').replaceAll('\\', '/')}`,
        ].join('\n'),
      )
      expect(framesExisted).toBe(true)
      expect(existsSync(dir)).toBe(false)
    })

    it('codex：关键帧通过 images 传入，超过 10 张时均匀抽取，提示词列出全部路径', async () => {
      route({
        get: runStates(
          json({}, 404),
          json({
            status: 'success',
            result: { output: '{"a":1}', engine: 'codex', durationMs: 5 },
          }),
        ),
      })
      const many = Array.from({ length: 12 }, () => ({
        bytes: Buffer.from([1]),
        extension: 'jpg' as const,
      }))
      const adapter = createAdapter({ engines: { ...AGY_ENGINES, 'video-analysis': 'codex' } })
      const result = await adapter.analyzeVideo({
        idempotencyKey: 'va-2',
        prompt: '分析视频',
        outputSchema: { type: 'object' },
        frames: many,
        timeoutMs: 5_000,
      })
      expect(result.output).toEqual({ a: 1 })
      const start = calls.find(c => c.path.startsWith('/api/workflows/codex-task/start'))
      const inputData = (start?.body as { inputData: { images: string[]; task: string } }).inputData
      expect(inputData.images).toHaveLength(10)
      expect(inputData.images[0]).toContain('frame-01.jpg')
      expect(inputData.images[9]).toContain('frame-12.jpg')
      expect(inputData.task).toContain('12. ')
    })
  })

  describe('assessKnowledgeCandidate', () => {
    const assessInput = { idempotencyKey: 'assess-1', prompt: '评估这条内容', timeoutMs: 5_000 }

    it('只读模式运行并返回校验后的评估', async () => {
      const assessment = {
        recommendation: 'accept',
        score: 80,
        reasons: ['来源可靠'],
        suggestedTitle: '',
      }
      route({
        get: runStates(json({}, 404), json(agyResult({ structured_output: assessment }))),
      })
      expect(await createAdapter().assessKnowledgeCandidate(assessInput)).toEqual({
        recommendation: 'accept',
        score: 80,
        reasons: ['来源可靠'],
        suggestedTitle: null,
        engine: 'agy',
        durationMs: 1200,
      })
      expect(startBody().inputData).toMatchObject({ mode: 'plan', outputFormat: 'json' })
    })

    it('评估格式不符时不可重试', async () => {
      route({
        get: () =>
          json(
            agyResult({ structured_output: { recommendation: 'maybe', score: 120, reasons: [] } }),
          ),
      })
      const error = await captureError(createAdapter().assessKnowledgeCandidate(assessInput))
      expect(error.retryable).toBe(false)
      expect(error.message).toContain('入库评估')
    })
  })

  describe('collectSocialVideos / inferAudiencePersona', () => {
    const outputSchema = {
      type: 'object',
      additionalProperties: false,
      properties: { videos: { type: 'array' } },
      required: ['videos'],
    }
    const taskInput = {
      idempotencyKey: 'col-1-social',
      prompt: '采集热门视频',
      outputSchema,
      timeoutMs: 5_000,
    }

    it('热门视频：只读模式开启联网搜索，原样传入调用方的 JSON Schema，返回未经业务校验的结果', async () => {
      const output = { videos: [{ url: 'https://www.tiktok.com/@a/video/1' }] }
      route({ get: runStates(json({}, 404), json(agyResult({ structured_output: output }))) })

      const result = await createAdapter().collectSocialVideos(taskInput)

      expect(result).toEqual({ output, engine: 'agy', durationMs: 1200 })
      expect(calls.some(c => c.path.startsWith(`${BASE}/create-run?runId=col-1-social`))).toBe(true)
      expect(startBody().inputData).toEqual({
        task: '采集热门视频',
        timeoutMs: 5_000,
        outputFormat: 'json',
        mode: 'plan',
        webSearch: true,
        jsonSchema: outputSchema,
      })
    })

    it('用户画像使用 audience-persona 能力的引擎（codex），并解析纯 JSON 输出', async () => {
      route({
        get: runStates(
          json({}, 404),
          json({
            status: 'success',
            result: { output: '{"summary":"画像"}', engine: 'codex', durationMs: 7 },
          }),
        ),
      })
      const adapter = createAdapter({ engines: { ...AGY_ENGINES, 'audience-persona': 'codex' } })
      const result = await adapter.inferAudiencePersona({
        ...taskInput,
        idempotencyKey: 'p-1-persona',
      })
      expect(result).toEqual({ output: { summary: '画像' }, engine: 'codex', durationMs: 7 })
      const start = calls.find(c => c.path.startsWith('/api/workflows/codex-task/start'))
      expect((start?.body as { inputData: Record<string, unknown> }).inputData).toMatchObject({
        webSearch: true,
        mode: 'plan',
        jsonSchema: outputSchema,
      })
    })

    it('输出不是 JSON 时不可重试', async () => {
      route({ get: () => json(agyResult({ response: '找不到视频' })) })
      const error = await captureError(createAdapter().collectSocialVideos(taskInput))
      expect(error.retryable).toBe(false)
    })

    it('首页助手：只读模式、不开启联网搜索，使用 assistant-chat 能力的引擎', async () => {
      const output = { reply: '回答', actions: [] }
      route({
        get: runStates(
          json({}, 404),
          json({
            status: 'success',
            result: { output: JSON.stringify(output), engine: 'codex', durationMs: 9 },
          }),
        ),
      })
      const adapter = createAdapter({ engines: { ...AGY_ENGINES, 'assistant-chat': 'codex' } })
      const result = await adapter.answerAssistant({ ...taskInput, idempotencyKey: 'm-1-reply-1' })
      expect(result).toEqual({ output, engine: 'codex', durationMs: 9 })
      const start = calls.find(c => c.path.startsWith('/api/workflows/codex-task/start'))
      expect((start?.body as { inputData: Record<string, unknown> }).inputData).toEqual({
        task: '采集热门视频',
        timeoutMs: 5_000,
        outputFormat: 'json',
        mode: 'plan',
        jsonSchema: outputSchema,
      })
    })
  })
})

describe('sampleEvenly', () => {
  it('不超过上限时原样返回，超过时均匀抽取并保留首尾', () => {
    expect(sampleEvenly([1, 2, 3], 10)).toEqual([1, 2, 3])
    const items = Array.from({ length: 16 }, (_, i) => i)
    const sampled = sampleEvenly(items, 10)
    expect(sampled).toHaveLength(10)
    expect(sampled[0]).toBe(0)
    expect(sampled[9]).toBe(15)
    expect([...sampled].sort((a, b) => a - b)).toEqual(sampled)
  })
})

describe('parseCodexJsonOutput', () => {
  it('解析纯 JSON 与 ```json 代码块', () => {
    expect(parseCodexJsonOutput('{"a":1}')).toEqual({ a: 1 })
    expect(parseCodexJsonOutput('```json\n{"a":1}\n```')).toEqual({ a: 1 })
  })

  it.each(['plain', '[1]'])('%s 不可重试', output => {
    expect(() => parseCodexJsonOutput(output)).toThrow(IntegrationError)
  })
})

describe('parseAgyJsonOutput', () => {
  it('优先使用 structured_output', () => {
    expect(
      parseAgyJsonOutput(JSON.stringify({ structured_output: { a: 1 }, response: '{"b":2}' })),
    ).toEqual({ a: 1 })
  })

  it('没有 structured_output 时解析 response', () => {
    expect(parseAgyJsonOutput(JSON.stringify({ response: '{"b":2}' }))).toEqual({ b: 2 })
  })

  it.each([
    ['不是 JSON', 'plain text', '不是 JSON'],
    ['状态不是 SUCCESS', JSON.stringify({ status: 'ERROR', response: 'quota' }), 'ERROR'],
    ['response 不是 JSON', JSON.stringify({ response: '好的' }), '未返回结构化结果'],
    ['response 是数组', JSON.stringify({ response: '[1]' }), '未返回结构化结果'],
    ['没有结果', JSON.stringify({}), '未返回结构化结果'],
  ])('%s 时抛出不可重试错误', (_name, output, message) => {
    let caught: unknown
    try {
      parseAgyJsonOutput(output)
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(IntegrationError)
    expect((caught as IntegrationError).retryable).toBe(false)
    expect((caught as IntegrationError).message).toContain(message)
  })
})
