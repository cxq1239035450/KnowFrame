/**
 * @file Mastra Agent 适配器测试
 * @description 用替身 fetch 模拟 Mastra workflow HTTP API，验证幂等的创建/启动/轮询流程、运行复用、错误的可重试判定、超时取消、按能力选择 agy / codex 引擎，agy 超长提示词改由本机临时文件传递，codex 边采边交（可写沙箱、专属目录、轮询交出新增条目，agy 不启用），以及脚本、画面代码、情报采集、视频分析、入库评估、产品三视图与角色设定图（提示词组装、限制仅读取本次工作目录与本次 agy 会话内的图片并校验签名、agy 回复不是 JSON 时从会话目录按修改时间取最新图片补回）各类调用的输入组装与结果解析。
 */
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { mkdir, mkdtemp, readdir, rm, symlink, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { basename, join } from 'path'
import { setTimeout as sleep } from 'timers/promises'
import { Logger } from '@nestjs/common'
import { encodeSolidPng } from '@utils/image.util'
import {
  AGY_INLINE_TASK_MAX_CHARS,
  buildCharacterSheetPrompt,
  buildProductViewsPrompt,
  MastraAgentAdapter,
  parseAgyJsonOutput,
  parseCodexJsonOutput,
  agyConversationId,
  sampleEvenly,
  type MastraAgentAdapterOptions,
} from '../agent/adapters/mastra.adapter'
import { readAllowedImage } from '../agent/adapters/product-sheet-files'
import { IntegrationError } from '../integration.error'

const VIEW_PNG = encodeSolidPng(2, 2, [10, 20, 30])
const toPosix = (path: string): string => path.replaceAll('\\', '/')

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
  'product-views': 'agy',
  'audience-persona': 'agy',
  'intel-social-summary': 'agy',
  'assistant-chat': 'agy',
  'enterprise-profile': 'agy',
  'review-lessons': 'agy',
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

    it('agy 的超长提示词写入临时文件，只传文件路径并授权该目录，结束后清理', async () => {
      const longPrompt = `开头${'长'.repeat(AGY_INLINE_TASK_MAX_CHARS)}结尾`
      let fileAtStart = ''
      route({
        get: runStates(json({}, 404), json(agyResult({ structured_output: draft }))),
        start: call => {
          const { inputData } = call.body as { inputData: { task: string } }
          const path = /本机 UTF-8 文本文件：(.+)$/m.exec(inputData.task)?.[1] ?? ''
          fileAtStart = existsSync(path) ? readFileSync(path, 'utf8') : ''
          return json({ message: 'started' })
        },
      })

      await createAdapter().draftVideoScript(scriptInput({ prompt: longPrompt }))

      const { inputData } = startBody()
      const dir = join(tmpdir(), 'knowframe-agent-task', RUN_ID)
      const taskPath = join(dir, 'task.md').replaceAll('\\', '/')
      expect(inputData.task).toContain(`本机 UTF-8 文本文件：${taskPath}`)
      expect(String(inputData.task).length).toBeLessThan(500)
      expect(inputData.addDirs).toEqual([dir])
      expect(fileAtStart).toBe(longPrompt)
      expect(existsSync(dir)).toBe(false)
    })

    it('超长提示词与参考图片同时存在时两个目录都授权', async () => {
      route({ get: runStates(json({}, 404), json(agyResult({ structured_output: draft }))) })
      await createAdapter().draftVideoScript(
        scriptInput({
          prompt: '长'.repeat(AGY_INLINE_TASK_MAX_CHARS + 1),
          image: { bytes: Buffer.from([1]), extension: 'png' },
        }),
      )
      expect(startBody().inputData.addDirs).toEqual([
        join(tmpdir(), 'knowframe-agent', RUN_ID),
        join(tmpdir(), 'knowframe-agent-task', RUN_ID),
      ])
    })

    it('未超过上限的提示词仍通过参数直接传递', async () => {
      route({ get: runStates(json({}, 404), json(agyResult({ structured_output: draft }))) })
      const prompt = '长'.repeat(AGY_INLINE_TASK_MAX_CHARS)
      await createAdapter().draftVideoScript(scriptInput({ prompt }))
      expect(startBody().inputData.task).toBe(prompt)
      expect(startBody().inputData).not.toHaveProperty('addDirs')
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

    it('codex 边采边交：可写沙箱运行在专属目录，轮询时交出新增条目，结束后删除目录', async () => {
      const item = { url: 'https://www.tiktok.com/@a/video/1' }
      const output = { videos: [item, { url: 'https://www.tiktok.com/@a/video/2' }] }
      let polls = 0
      route({
        get: () => {
          polls += 1
          if (polls === 1) return json({}, 404)
          const start = calls.find(c => c.path.startsWith('/api/workflows/codex-task/start'))
          const cwd = (start?.body as { inputData: { cwd: string } }).inputData.cwd
          // 第一次轮询时条目还没写完整，之后补全换行
          if (polls === 2) writeFileSync(join(cwd, 'partial-items.jsonl'), JSON.stringify(item))
          if (polls === 3) {
            writeFileSync(join(cwd, 'partial-items.jsonl'), `${JSON.stringify(item)}\nnot json\n`)
            return json({ status: 'running' })
          }
          if (polls < 4) return json({ status: 'running' })
          return json({
            status: 'success',
            result: { output: JSON.stringify(output), engine: 'codex', durationMs: 9 },
          })
        },
      })
      const delivered: Record<string, unknown>[][] = []
      const adapter = createAdapter({ engines: { ...AGY_ENGINES, 'intel-social': 'codex' } })

      const result = await adapter.collectSocialVideos({
        ...taskInput,
        onPartialItems: async items => {
          delivered.push(items)
        },
      })

      expect(result.output).toEqual(output)
      expect(delivered).toEqual([[item]])
      const start = calls.find(c => c.path.startsWith('/api/workflows/codex-task/start'))
      const inputData = (start?.body as { inputData: Record<string, unknown> }).inputData
      expect(inputData).toMatchObject({ mode: 'accept-edits', webSearch: true })
      expect(inputData.task).toEqual(expect.stringContaining('partial-items.jsonl'))
      expect(basename(String(inputData.cwd))).toBe('col-1-social')
      expect(existsSync(String(inputData.cwd))).toBe(false)
    })

    it('agy 不支持边采边交：仍以只读模式运行，只返回最终结果', async () => {
      const output = { videos: [] }
      route({ get: runStates(json({}, 404), json(agyResult({ structured_output: output }))) })
      const onPartialItems = jest.fn(async () => undefined)

      await createAdapter().collectSocialVideos({ ...taskInput, onPartialItems })

      expect(onPartialItems).not.toHaveBeenCalled()
      expect(startBody().inputData).toMatchObject({ mode: 'plan', task: '采集热门视频' })
      expect(startBody().inputData.cwd).toBeUndefined()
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

    it('profileEnterprise 使用 enterprise-profile 能力的引擎并开启联网搜索', async () => {
      const output = { name: '企业画像' }
      route({
        get: runStates(
          json({}, 404),
          json({
            status: 'success',
            result: { output: JSON.stringify(output), engine: 'codex', durationMs: 5 },
          }),
        ),
      })
      const adapter = createAdapter({
        engines: { ...AGY_ENGINES, 'enterprise-profile': 'codex' },
      })
      const result = await adapter.profileEnterprise({
        ...taskInput,
        idempotencyKey: 'e-1-enterprise-profile',
      })
      expect(result).toEqual({ output, engine: 'codex', durationMs: 5 })
      const start = calls.find(c => c.path.startsWith('/api/workflows/codex-task/start'))
      const inputData = (start?.body as { inputData: Record<string, unknown> }).inputData
      expect(inputData).toMatchObject({ mode: 'plan', jsonSchema: outputSchema, webSearch: true })
    })

    it('summarizeReviewLessons 使用 review-lessons 能力的引擎且不联网', async () => {
      const output = { lessons: [] }
      route({
        get: runStates(
          json({}, 404),
          json({
            status: 'success',
            result: { output: JSON.stringify(output), engine: 'codex', durationMs: 5 },
          }),
        ),
      })
      const adapter = createAdapter({ engines: { ...AGY_ENGINES, 'review-lessons': 'codex' } })
      const result = await adapter.summarizeReviewLessons({
        ...taskInput,
        idempotencyKey: 'run-1-review-lessons',
      })
      expect(result).toEqual({ output, engine: 'codex', durationMs: 5 })
      const start = calls.find(c => c.path.startsWith('/api/workflows/codex-task/start'))
      const inputData = (start?.body as { inputData: Record<string, unknown> }).inputData
      expect(inputData).toMatchObject({ mode: 'plan', jsonSchema: outputSchema })
      expect(inputData.webSearch).toBeFalsy()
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

  it('空回复且有被拒绝的操作时在错误中说明', () => {
    const output = JSON.stringify({
      status: 'SUCCESS',
      response: '',
      denied_actions: [
        { action: 'command', display_name: 'Bash' },
        { action: 'command', display_name: 'Bash' },
      ],
    })
    expect(() => parseAgyJsonOutput(output)).toThrow(
      'agy 未返回结构化结果：空回复（agy 被拒绝的操作：Bash）',
    )
  })

  it('denied_actions 格式不符时忽略', () => {
    const output = JSON.stringify({ response: '', denied_actions: 'Bash' })
    expect(() => parseAgyJsonOutput(output)).toThrow('agy 未返回结构化结果：空回复')
  })
})

describe('buildProductViewsPrompt', () => {
  const input = {
    idempotencyKey: 'gen-1-views-1',
    productDescription: '用户文案：降噪耳机',
    timeoutMs: 5_000,
  }

  it('说明生成一张三视图设定图，列出产品说明、参考图片、修改意见与另存路径', () => {
    const prompt = buildProductViewsPrompt(
      { ...input, note: '背景更亮' },
      'C:\\tmp\\work',
      [{ label: '用户上传的产品照片', path: 'C:/tmp/work/product.png' }],
      'codex',
    )
    expect(prompt).toContain('生成一张“三视图设定图”')
    expect(prompt).toContain('## 产品说明\n用户文案：降噪耳机')
    expect(prompt).toContain('- 用户上传的产品照片：C:/tmp/work/product.png')
    expect(prompt).toContain('## 修改意见\n背景更亮')
    expect(prompt).toContain('C:/tmp/work/sheet.png')
    expect(prompt).toContain('image 填写生成图片在本机的绝对路径')
  })

  it('有当前设定图时修改意见要求在其基础上调整', () => {
    const prompt = buildProductViewsPrompt(
      { ...input, note: '背景更亮', previousSheet: { bytes: VIEW_PNG, extension: 'png' } },
      '/tmp/w',
      [{ label: '当前设定图', path: '/tmp/w/previous-sheet.png' }],
      'agy',
    )
    expect(prompt).toContain('在“当前设定图”的基础上按以下意见调整，其余保持不变：')
    expect(prompt).toContain('- 当前设定图：/tmp/w/previous-sheet.png')
  })

  it('没有文字说明、参考图片与修改意见时不输出对应段落', () => {
    const prompt = buildProductViewsPrompt(
      { ...input, productDescription: '' },
      '/tmp/w',
      [],
      'agy',
    )
    expect(prompt).toContain('（无文字说明，以参考图片为准）')
    expect(prompt).not.toContain('## 参考图片')
    expect(prompt).not.toContain('## 修改意见')
    expect(prompt).toContain('直接按文字描述调用图片生成工具')
    expect(prompt).not.toContain('sheet.png')
  })
})

describe('buildCharacterSheetPrompt', () => {
  it('说明生成同一角色的正侧背全身设定图，列出角色说明、参考图片与修改意见', () => {
    const prompt = buildCharacterSheetPrompt(
      {
        idempotencyKey: 'char-1-sheet-2',
        characterDescription: '角色名称：小林\n外观：短发',
        referenceImages: [{ bytes: VIEW_PNG, extension: 'png' }],
        previousSheet: { bytes: VIEW_PNG, extension: 'png' },
        note: '换成红色外套',
        timeoutMs: 5_000,
      },
      'C:\\tmp\\work',
      [
        { label: '当前设定图', path: 'C:/tmp/work/previous-sheet.png' },
        { label: '角色参考图 1', path: 'C:/tmp/work/reference-1.png' },
      ],
      'codex',
    )
    expect(prompt).toContain('生成一张“角色设定图”')
    expect(prompt).toContain('正面、侧面（向右转 90°）、背面（转 180°）全身像')
    expect(prompt).toContain('## 角色说明\n角色名称：小林\n外观：短发')
    expect(prompt).toContain('- 角色参考图 1：C:/tmp/work/reference-1.png')
    expect(prompt).toContain('在“当前设定图”的基础上按以下意见调整，其余保持不变：\n换成红色外套')
    expect(prompt).toContain('C:/tmp/work/sheet.png')
  })

  it('agy 引擎且没有参考图时只按文字描述生成', () => {
    const prompt = buildCharacterSheetPrompt(
      { idempotencyKey: 'k', characterDescription: '', referenceImages: [], timeoutMs: 1 },
      '/tmp/w',
      [],
      'agy',
    )
    expect(prompt).toContain('（无文字说明，以参考图片为准）')
    expect(prompt).toContain('直接按文字描述调用图片生成工具')
    expect(prompt).not.toContain('## 修改意见')
  })
})

describe('agyConversationId', () => {
  it('取信封中的会话 id，拒绝非信封与含路径字符的 id', () => {
    expect(agyConversationId(JSON.stringify({ conversation_id: 'd7dde975-a1' }))).toBe(
      'd7dde975-a1',
    )
    expect(agyConversationId(JSON.stringify({ conversation_id: '../x' }))).toBeUndefined()
    expect(agyConversationId(JSON.stringify({ conversation_id: 1 }))).toBeUndefined()
    expect(agyConversationId('not json')).toBeUndefined()
  })
})

describe('readAllowedImage', () => {
  let root: string
  let outside: string

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'knowframe-views-root-'))
    outside = await mkdtemp(join(tmpdir(), 'knowframe-views-outside-'))
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
    await rm(outside, { recursive: true, force: true })
  })

  it('读取允许目录内（含子目录）的图片并识别扩展名', async () => {
    await mkdir(join(root, 'session'), { recursive: true })
    const path = join(root, 'session', 'front.png')
    await writeFile(path, VIEW_PNG)
    expect(await readAllowedImage(path, [outside, root])).toEqual({
      bytes: VIEW_PNG,
      extension: 'png',
    })
  })

  it('相对路径、不存在、越界或用 .. 跳出允许目录的路径返回 undefined', async () => {
    const escaped = join(outside, 'x.png')
    await writeFile(escaped, VIEW_PNG)
    expect(await readAllowedImage('front.png', [root])).toBeUndefined()
    expect(await readAllowedImage(join(root, 'missing.png'), [root])).toBeUndefined()
    expect(await readAllowedImage(escaped, [root])).toBeUndefined()
    expect(await readAllowedImage(join(root, '..', basename(outside), 'x.png'), [root])).toBe(
      undefined,
    )
    expect(await readAllowedImage(root, [root])).toBeUndefined()
  })

  it('目录、空文件、超过 20MB 或不是图片的文件返回 undefined', async () => {
    await mkdir(join(root, 'dir.png'))
    await writeFile(join(root, 'empty.png'), Buffer.alloc(0))
    await writeFile(join(root, 'text.png'), 'not an image')
    const huge = Buffer.alloc(20 * 1024 * 1024 + 1)
    VIEW_PNG.copy(huge)
    await writeFile(join(root, 'huge.png'), huge)
    for (const name of ['dir.png', 'empty.png', 'text.png', 'huge.png']) {
      expect(await readAllowedImage(join(root, name), [root])).toBeUndefined()
    }
  })
})

describe('MastraAgentAdapter.generateProductViews', () => {
  const KEY = 'gen-1-views-1'
  const workDir = join(tmpdir(), 'knowframe-agent', KEY)
  let fetchMock: jest.SpiedFunction<typeof fetch>
  let starts: Record<string, unknown>[]
  let sessionDir: string

  const viewsInput = (overrides: Record<string, unknown> = {}) => ({
    idempotencyKey: KEY,
    productDescription: '用户文案：降噪耳机',
    timeoutMs: 5_000,
    ...overrides,
  })

  /** onStart 模拟 CLI 运行期间写出图片，返回 CLI 汇报的 JSON */
  const routeViews = (
    onStart: (inputData: Record<string, unknown>) => Promise<unknown>,
    engine = 'agy',
    raw = false,
  ): void => {
    let output: unknown = null
    let started = false
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input))
      if ((init?.method ?? 'GET') === 'GET') {
        if (!started) return json({}, 404)
        const text =
          engine === 'codex' || raw
            ? JSON.stringify(output)
            : JSON.stringify({ structured_output: output })
        return json({ status: 'success', result: { output: text, engine, durationMs: 42 } })
      }
      if (url.pathname.endsWith('/start')) {
        const { inputData } = JSON.parse(String(init?.body)) as {
          inputData: Record<string, unknown>
        }
        starts.push(inputData)
        output = await onStart(inputData)
        started = true
      }
      return json({ message: 'ok' })
    })
  }

  beforeEach(async () => {
    starts = []
    sessionDir = await mkdtemp(join(tmpdir(), 'knowframe-agy-brain-'))
    fetchMock = jest.spyOn(globalThis, 'fetch')
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined)
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined)
  })

  afterEach(async () => {
    jest.restoreAllMocks()
    await rm(sessionDir, { recursive: true, force: true })
  })

  it('可编辑模式运行，读回工作目录中的另存副本，结束后清理工作目录', async () => {
    let referencesAtStart: string[] = []
    routeViews(async () => {
      referencesAtStart = (await readdir(workDir)).sort()
      await writeFile(join(workDir, 'sheet.png'), VIEW_PNG)
      return { image: null }
    })

    const result = await createAdapter({ imageOutputDirs: [sessionDir] }).generateProductViews(
      viewsInput({
        productImage: { bytes: VIEW_PNG, extension: 'png' },
        previousSheet: { bytes: VIEW_PNG, extension: 'png' },
        note: '背景更亮',
      }),
    )

    expect(result.image).toEqual({ bytes: VIEW_PNG, extension: 'png' })
    expect(result).toMatchObject({ engine: 'agy', durationMs: 42 })
    const inputData = starts[0] ?? {}
    expect(inputData).toMatchObject({
      mode: 'accept-edits',
      cwd: workDir,
      outputFormat: 'json',
      timeoutMs: 5_000,
      addDirs: [workDir],
      jsonSchema: { properties: { image: { type: ['string', 'null'] } }, required: ['image'] },
    })
    expect(referencesAtStart).toEqual(['previous-sheet.png', 'product.png'])
    const task = String(inputData.task)
    expect(task).toContain(`用户上传的产品照片：${toPosix(join(workDir, 'product.png'))}`)
    expect(task).toContain(`当前设定图：${toPosix(join(workDir, 'previous-sheet.png'))}`)
    expect(task).toContain('## 修改意见')
    expect(task).toContain('不执行 Bash')
    expect(task).toContain('只用图片查看工具')
    expect(task).toContain('原始图片路径')
    expect(task).not.toContain(toPosix(join(workDir, 'sheet.png')))
    expect(existsSync(workDir)).toBe(false)
  })

  it('只读回 agy 信封所指本次会话内的图片', async () => {
    const dir = join(sessionDir, 'conv-1', 'artifacts')
    const reported = join(dir, 'generated.png')
    routeViews(
      async () => {
        await mkdir(dir, { recursive: true })
        await writeFile(reported, VIEW_PNG)
        return { conversation_id: 'conv-1', structured_output: { image: reported } }
      },
      'agy',
      true,
    )
    const result = await createAdapter({ imageOutputDirs: [sessionDir] }).generateProductViews(
      viewsInput(),
    )
    expect(result.image).toEqual({ bytes: VIEW_PNG, extension: 'png' })
  })

  it.each([
    ['会话根目录', 'agy', 'current', ''],
    ['其他会话', 'agy', 'current', 'other'],
    ['缺少会话标识', 'agy', undefined, 'other'],
    ['伪造会话路径', 'agy', '../other', 'other'],
    ['codex 不能借用 agy 的会话目录', 'codex', 'other', 'other'],
  ] as const)('%s 的图片不可读回', async (_, engine, conversationId, folder) => {
    const dir = join(sessionDir, folder)
    await mkdir(dir, { recursive: true })
    await mkdir(join(sessionDir, 'current'))
    const reported = join(dir, 'generated.png')
    await writeFile(reported, VIEW_PNG)
    routeViews(
      async () => {
        const image = { image: reported }
        const payload = engine === 'agy' ? { structured_output: image } : image
        return { ...payload, conversation_id: conversationId }
      },
      engine,
      true,
    )
    const adapter = createAdapter({
      imageOutputDirs: [sessionDir],
      engines: { ...AGY_ENGINES, 'product-views': engine },
    })
    await expect(adapter.generateProductViews(viewsInput())).rejects.toThrow(
      '没有生成可读取的三视图',
    )
  })

  it('忽略其他会话的路径并从本次会话取回正确图片', async () => {
    const current = join(sessionDir, 'current')
    const other = join(sessionDir, 'other')
    const foreign = join(other, 'generated.png')
    await mkdir(current)
    await mkdir(other)
    await writeFile(join(current, 'generated.png'), VIEW_PNG)
    await writeFile(foreign, encodeSolidPng(2, 2, [1, 2, 3]))
    routeViews(
      async () => ({ conversation_id: 'current', structured_output: { image: foreign } }),
      'agy',
      true,
    )
    const adapter = createAdapter({ imageOutputDirs: [sessionDir] })
    const result = await adapter.generateProductViews(viewsInput())
    expect(result.image.bytes).toEqual(VIEW_PNG)
  })

  it.each(['current', 'current/link'])('不沿目录联接 %s 读取其他会话图片', async link => {
    const other = join(sessionDir, 'other')
    const current = join(sessionDir, 'current')
    await mkdir(other)
    await writeFile(join(other, 'generated.png'), VIEW_PNG)
    if (link !== 'current') await mkdir(current)
    const linked = join(sessionDir, link)
    await symlink(other, linked, 'junction')
    routeViews(
      async () => ({
        conversation_id: 'current',
        structured_output: { image: join(linked, 'generated.png') },
      }),
      'agy',
      true,
    )
    const adapter = createAdapter({ imageOutputDirs: [sessionDir] })
    await expect(adapter.generateProductViews(viewsInput())).rejects.toThrow(
      '没有生成可读取的三视图',
    )
  })

  it('codex 通过 images 附带参考图片并解析纯 JSON 输出', async () => {
    routeViews(async () => {
      await writeFile(join(workDir, 'sheet.webp'), VIEW_PNG)
      return { image: null }
    }, 'codex')
    const adapter = createAdapter({ engines: { ...AGY_ENGINES, 'product-views': 'codex' } })
    const result = await adapter.generateProductViews(
      viewsInput({ productImage: { bytes: VIEW_PNG, extension: 'png' } }),
    )
    expect(result.image.extension).toBe('png')
    expect(starts[0]?.images).toEqual([join(workDir, 'product.png')])
    expect(starts[0]).not.toHaveProperty('addDirs')
  })

  it('汇报的路径越界或不是图片且没有另存副本时不可重试', async () => {
    const outsideDir = await mkdtemp(join(tmpdir(), 'knowframe-views-outside-'))
    try {
      const outsideImage = join(outsideDir, 'sheet.png')
      await writeFile(outsideImage, VIEW_PNG)
      routeViews(async () => ({ image: outsideImage }))

      const error = await captureError(
        createAdapter({ imageOutputDirs: [sessionDir] }).generateProductViews(viewsInput()),
      )
      expect(error.retryable).toBe(false)
      expect(error.message).toContain('没有生成可读取的三视图设定图')
      expect(existsSync(workDir)).toBe(false)
    } finally {
      await rm(outsideDir, { recursive: true, force: true })
    }
  })

  it('agy 最终回复不是 JSON 时，按会话 id 从会话目录顶层取最新的图片', async () => {
    const conversation = join(sessionDir, 'conv-1')
    routeViews(
      async () => {
        await mkdir(join(conversation, '.system_generated'), { recursive: true })
        await writeFile(join(conversation, 'older.png'), VIEW_PNG)
        await writeFile(join(conversation, '.system_generated', 'ignored.png'), VIEW_PNG)
        await writeFile(join(conversation, 'notes.md'), 'x')
        await sleep(20)
        await writeFile(join(conversation, 'latest.jpg'), encodeSolidPng(2, 2, [1, 2, 3]))
        return {
          status: 'SUCCESS',
          response: '正在根据参考图生成设定图…',
          conversation_id: 'conv-1',
        }
      },
      'agy',
      true,
    )
    const result = await createAdapter({ imageOutputDirs: [sessionDir] }).generateProductViews(
      viewsInput(),
    )
    expect(result.image.bytes).toEqual(encodeSolidPng(2, 2, [1, 2, 3]))
  })

  const deniedSheet = {
    status: 'SUCCESS',
    conversation_id: 'conv-1',
    response: '',
    denied_actions: [{ action: 'command', display_name: 'Bash' }],
  }

  it('首轮 Bash 被拒且没有成图时提示手动重试，不触发第二次生成或给出网页工具建议', async () => {
    routeViews(async () => deniedSheet, 'agy', true)
    const error = await captureError(
      createAdapter({ imageOutputDirs: [sessionDir] }).generateProductViews(viewsInput()),
    )
    expect(error.message).toContain('生成三视图时尝试执行终端命令')
    expect(error.message).toContain('重新生成或上传三视图')
    expect(error.message).not.toMatch(/只读模式|联网搜索|网页读取/)
    expect(error.retryable).toBe(false)
    expect(starts).toHaveLength(1)
    expect(starts[0]).toMatchObject({ mode: 'accept-edits' })
    expect(starts[0]?.task).toContain('没有参考图片')
    expect(starts[0]?.task).not.toContain('sheet.png')
  })

  it('空回复后只重查当前会话，能取回延迟落盘的 artifacts 图片', async () => {
    const dir = join(sessionDir, 'conv-1', 'artifacts')
    let write: Promise<void> | undefined
    routeViews(
      async () => {
        write = sleep(45).then(async () => {
          await mkdir(dir, { recursive: true })
          await writeFile(join(dir, 'result.png'), VIEW_PNG)
        })
        return deniedSheet
      },
      'agy',
      true,
    )
    try {
      const result = await createAdapter({ imageOutputDirs: [sessionDir] }).generateProductViews(
        viewsInput(),
      )
      expect(result.image.bytes).toEqual(VIEW_PNG)
      expect(starts).toHaveLength(1)
    } finally {
      await write
    }
  })

  it('不会把输入图、上传图和指向其他会话的 artifacts 当作成图', async () => {
    const dir = join(sessionDir, 'conv-1')
    await mkdir(join(dir, '.user_uploaded'), { recursive: true })
    await writeFile(join(dir, '.user_uploaded', 'picture.png'), VIEW_PNG)
    const other = join(sessionDir, 'other')
    await mkdir(other)
    await writeFile(join(other, 'generated.png'), VIEW_PNG)
    await symlink(other, join(dir, 'artifacts'), 'junction')
    routeViews(
      async () => ({ ...deniedSheet, structured_output: { image: join(workDir, 'product.png') } }),
      'agy',
      true,
    )
    await expect(
      createAdapter({ imageOutputDirs: [sessionDir] }).generateProductViews(
        viewsInput({
          productImage: { bytes: VIEW_PNG, extension: 'png' },
        }),
      ),
    ).rejects.toThrow('未找到成图')
    expect(starts).toHaveLength(1)
  })

  it('agy 回复不是 JSON 且会话目录中没有图片时，保留原始错误且不可重试', async () => {
    routeViews(
      async () => ({ status: 'SUCCESS', response: '还在画', conversation_id: 'conv-empty' }),
      'agy',
      true,
    )
    const error = await captureError(
      createAdapter({ imageOutputDirs: [sessionDir] }).generateProductViews(viewsInput()),
    )
    expect(error.retryable).toBe(false)
    expect(error.message).toContain('agy 未返回结构化结果')
  })

  it('返回结果不符合格式时不可重试', async () => {
    routeViews(async () => ({ image: 42 }))
    const error = await captureError(createAdapter().generateProductViews(viewsInput()))
    expect(error.retryable).toBe(false)
    expect(error.message).toContain('三视图设定图结果不符合要求')
  })

  it('素材图继续优化：当前版本写成 base-image 排在最前，不会被当作成图读回', async () => {
    const materialInput = {
      idempotencyKey: KEY,
      prompt: '城市夜景',
      aspectRatio: '9:16',
      references: [
        {
          label: '用户上传的产品照片',
          kind: 'product' as const,
          image: { bytes: VIEW_PNG, extension: 'png' as const },
        },
      ],
      refine: {
        baseImage: { bytes: VIEW_PNG, extension: 'png' as const },
        instruction: '背景更暗',
      },
      timeoutMs: 5_000,
    }
    let referencesAtStart: string[] = []
    routeViews(async () => {
      referencesAtStart = (await readdir(workDir)).sort()
      return { image: null }
    })
    const error = await captureError(
      createAdapter({ imageOutputDirs: [sessionDir] }).generateMaterialImage(materialInput),
    )
    expect(error.message).toContain('没有生成可读取的素材图')
    expect(referencesAtStart).toEqual(['base-image.png', 'product.png'])
    const task = String(starts[0]?.task)
    expect(task).toContain(
      `当前版本（在这张图的基础上修改）：${toPosix(join(workDir, 'base-image.png'))}`,
    )
    expect(task).toContain('背景更暗')
  })
})
