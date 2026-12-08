/**
 * @file Agent Mastra 适配器
 * @description 通过 Mastra HTTP API 驱动承接本机 CLI 的 workflow（agy-task 调用 agy / Antigravity，codex-task 调用 codex），按能力选择执行引擎，实现短视频脚本、Remotion 画面代码、情报采集、爆款内容采集、分版位用户画像推断、爆款规律总结、视频分析、入库评估与首页助手问答；以幂等键作为 runId 复用同一次运行，负责请求超时、轮询与整体超时取消、错误转换为 IntegrationError 以及返回数据的 Zod 校验。Mastra 与 KnowFrame 运行在同一台机器上，图片通过本机临时文件传给 CLI。
 */
import { access, mkdir, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { setTimeout as sleep } from 'timers/promises'
import { Logger } from '@nestjs/common'
import { IntelSourceType, KnowledgeAssessmentRecommendation } from '@knowframe/shared'
import { z } from 'zod'
import { describeNetworkError, IntegrationError } from '../../integration.error'
import type { EngineInfo, ImageAsset } from '../../integration.types'
import type {
  AgentCapability,
  AgentPort,
  AnalyzeVideoInput,
  AssessKnowledgeInput,
  AssessKnowledgeResult,
  AuthorVideoCompositionInput,
  CollectedIntelDocument,
  CollectIntelInput,
  CollectIntelResult,
  DraftVideoScriptInput,
  DraftVideoScriptResult,
  StructuredOutputResult,
  StructuredTaskInput,
} from '../agent.port'

/** Mastra 中执行 Agent 任务的 CLI */
export type MastraEngine = 'agy' | 'codex'

export interface MastraAgentAdapterOptions {
  apiUrl: string
  /** Mastra 未开启鉴权时为空 */
  apiKey?: string
  /** 每种 CLI 对应的 workflow id */
  workflows: Record<MastraEngine, string>
  /** 默认引擎，用于 engine 展示 */
  defaultEngine: MastraEngine
  /** 每项能力使用的 CLI */
  engines: Record<AgentCapability, MastraEngine>
  requestTimeoutMs: number
  pollIntervalMs: number
  /** 在 CLI 自身超时之外额外等待的时间，覆盖 Mastra 调度与进程退出的耗时 */
  timeoutGraceMs?: number
}

const CAPABILITY = 'agent'
const DEFAULT_TIMEOUT_GRACE_MS = 60_000
const EXCERPT_LENGTH = 300

const WORKFLOW_ENV_VARS: Record<MastraEngine, string> = {
  agy: 'MASTRA_AGY_WORKFLOW_ID',
  codex: 'MASTRA_CODEX_WORKFLOW_ID',
}

/** codex-task 的 images 最多 10 张 */
const MAX_CODEX_IMAGES = 10

const IN_PROGRESS_STATUSES = new Set(['running', 'pending'])

const RunStateSchema = z.object({
  status: z.string(),
  result: z.unknown().optional(),
  error: z.unknown().optional(),
})
type RunState = z.infer<typeof RunStateSchema>

const CliTaskResultSchema = z.object({
  output: z.string(),
  engine: z.string(),
  durationMs: z.number(),
})
type CliTaskResult = z.infer<typeof CliTaskResultSchema>

/** agy 以 --output-format json 运行时打印的结果信封 */
const AgyEnvelopeSchema = z.object({
  status: z.string().nullish(),
  response: z.unknown().optional(),
  structured_output: z.unknown().optional(),
  conversation_id: z.unknown().optional(),
})

// codex 按 OpenAI 严格结构化输出校验 JSON Schema：每个对象都要 additionalProperties: false 且列全 required
function intelJsonSchema(maxItems: number): Record<string, unknown> {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      documents: {
        type: 'array',
        maxItems,
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            url: { type: 'string' },
            sourceName: { type: 'string' },
            title: { type: 'string' },
            content: { type: 'string' },
            sourceType: { type: 'string', enum: Object.values(IntelSourceType) },
            publishedAt: { type: ['string', 'null'] },
          },
          required: ['url', 'sourceName', 'title', 'content', 'sourceType', 'publishedAt'],
        },
      },
    },
    required: ['documents'],
  }
}

const IntelRawResultSchema = z.object({ documents: z.array(z.unknown()) })

const HttpUrlSchema = z
  .string()
  .trim()
  .refine(value => {
    try {
      const { protocol } = new URL(value)
      return protocol === 'http:' || protocol === 'https:'
    } catch {
      return false
    }
  }, '必须是 http(s) 链接')

const IntelDocumentSchema = z.object({
  url: HttpUrlSchema,
  sourceName: z.string().trim().min(1),
  title: z.string().trim().min(1),
  content: z.string().trim().min(1),
  sourceType: z.enum(IntelSourceType),
  // Agent 给出的日期格式不统一，能解析的统一转为 ISO 8601，否则视为未知
  publishedAt: z
    .string()
    .nullish()
    .transform(value => {
      if (!value) return null
      const time = Date.parse(value)
      return Number.isNaN(time) ? null : new Date(time).toISOString()
    }),
})

const ASSESS_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  properties: {
    recommendation: { type: 'string', enum: Object.values(KnowledgeAssessmentRecommendation) },
    score: { type: 'integer', minimum: 0, maximum: 100 },
    reasons: { type: 'array', minItems: 1, maxItems: 10, items: { type: 'string' } },
    suggestedTitle: { type: ['string', 'null'] },
  },
  required: ['recommendation', 'score', 'reasons', 'suggestedTitle'],
}

const AssessResultSchema = z.object({
  recommendation: z.enum(KnowledgeAssessmentRecommendation),
  score: z.number().int().min(0).max(100),
  reasons: z.array(z.string().trim().min(1).max(500)).min(1).max(10),
  suggestedTitle: z
    .string()
    .trim()
    .max(200)
    .nullish()
    .transform(value => value || null),
})

type HttpMethod = 'GET' | 'POST'

/** fetch 超时抛出的是 DOMException，跨 realm 时 instanceof Error 不成立，按 name 判断 */
function errorName(error: unknown): string | undefined {
  return typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    typeof error.name === 'string'
    ? error.name
    : undefined
}

function errorMessage(error: unknown): string {
  if (typeof error === 'string') return error
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message
  }
  if (error === undefined || error === null) return '未知错误'
  return JSON.stringify(error)
}

function excerpt(text: string): string {
  return text.slice(0, EXCERPT_LENGTH)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stripFence(text: string): string {
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(text.trim())
  return match?.[1] ?? text
}

/**
 * 解析 agy JSON 信封中的结构化结果：优先使用 structured_output，否则把 response 当作 JSON（允许 ```json 代码块）。
 * 任何不符合预期的输出都不可重试：同样的提示词再次运行大概率得到同样的结果。
 */
export function parseAgyJsonOutput(output: string): Record<string, unknown> {
  let raw: unknown
  try {
    raw = JSON.parse(output)
  } catch (error) {
    throw new IntegrationError(CAPABILITY, `agy 返回的不是 JSON：${excerpt(output)}`, false, {
      cause: error,
    })
  }
  const parsed = AgyEnvelopeSchema.safeParse(raw)
  if (!parsed.success) {
    throw new IntegrationError(CAPABILITY, `agy 返回格式不符合预期：${excerpt(output)}`, false)
  }
  const envelope = parsed.data
  const response = typeof envelope.response === 'string' ? envelope.response : ''
  if (envelope.status && envelope.status !== 'SUCCESS') {
    throw new IntegrationError(
      CAPABILITY,
      `agy 执行未成功（${envelope.status}）：${excerpt(response)}`,
      false,
    )
  }
  if (isPlainObject(envelope.structured_output)) return envelope.structured_output
  if (typeof envelope.response === 'string') {
    let draft: unknown
    try {
      draft = JSON.parse(stripFence(envelope.response))
    } catch (error) {
      throw new IntegrationError(CAPABILITY, `agy 未返回结构化结果：${excerpt(response)}`, false, {
        cause: error,
      })
    }
    if (isPlainObject(draft)) return draft
  }
  throw new IntegrationError(CAPABILITY, `agy 未返回结构化结果：${excerpt(response)}`, false)
}

/** codex 的 json 输出是最后一条消息本身（按 JSON Schema 生成的对象，可能包裹 ```json 代码块） */
export function parseCodexJsonOutput(output: string): Record<string, unknown> {
  let raw: unknown
  try {
    raw = JSON.parse(stripFence(output))
  } catch (error) {
    throw new IntegrationError(CAPABILITY, `codex 返回的不是 JSON：${excerpt(output)}`, false, {
      cause: error,
    })
  }
  if (!isPlainObject(raw)) {
    throw new IntegrationError(CAPABILITY, `codex 未返回结构化结果：${excerpt(output)}`, false)
  }
  return raw
}

function parseJsonOutput(engine: MastraEngine, output: string): Record<string, unknown> {
  return engine === 'codex' ? parseCodexJsonOutput(output) : parseAgyJsonOutput(output)
}

function buildIntelPrompt(input: CollectIntelInput): string {
  return [
    input.prompt,
    '',
    '返回格式要求：',
    `- documents：最多 ${input.maxItems} 篇资料，每篇都必须是你实际打开过的网页。`,
    '- url：资料原文的 http(s) 链接；sourceName：来源网站或机构名称；title：原文标题。',
    '- content：忠于原文的要点整理（纯文本或 Markdown，300–1500 字），保留关键事实、数据与观点，不要整段照搬原文，不要编造。',
    `- sourceType：${Object.values(IntelSourceType).join(' | ')} 之一。`,
    '- publishedAt：原文发布时间（ISO 8601），无法确定时为 null。',
    '只返回符合 JSON Schema 的结果，不要创建或修改任何文件。',
  ].join('\n')
}

function buildAssessPrompt(input: AssessKnowledgeInput): string {
  return [
    input.prompt,
    '',
    '返回格式要求：',
    `- recommendation：${KnowledgeAssessmentRecommendation.ACCEPT}（值得入库）或 ${KnowledgeAssessmentRecommendation.REJECT}（不值得入库）。`,
    '- score：入库价值，0–100 的整数。',
    '- reasons：1–10 条中文理由。',
    '- suggestedTitle：建议的条目标题，沿用原标题时为 null。',
    '只返回符合 JSON Schema 的结果，不要创建或修改任何文件。',
  ].join('\n')
}

/** 幂等键可能包含路径不允许的字符，用作临时目录名前先替换 */
function safeDirName(key: string): string {
  return key.replace(/[^A-Za-z0-9_-]/g, '_')
}

/** 均匀抽取至多 max 项，保留首尾与时间顺序 */
export function sampleEvenly<T>(items: readonly T[], max: number): T[] {
  if (items.length <= max) return [...items]
  if (max <= 1) return items.slice(0, max)
  return Array.from(
    { length: max },
    (_, i) => items[Math.round((i * (items.length - 1)) / (max - 1))]!,
  )
}

function toPromptPath(path: string): string {
  return path.replaceAll('\\', '/')
}

export class MastraAgentAdapter implements AgentPort {
  readonly engine: EngineInfo
  private readonly logger = new Logger(MastraAgentAdapter.name)
  private readonly apiBase: string
  private readonly timeoutGraceMs: number

  constructor(private readonly options: MastraAgentAdapterOptions) {
    const workflow = options.workflows[options.defaultEngine]
    this.engine = { id: 'mastra', label: `Mastra（${workflow} → ${options.defaultEngine}）` }
    this.apiBase = `${options.apiUrl.replace(/\/+$/, '')}/api/workflows`
    this.timeoutGraceMs = options.timeoutGraceMs ?? DEFAULT_TIMEOUT_GRACE_MS
  }

  engineOf(capability: AgentCapability): EngineInfo {
    const engine = this.options.engines[capability]
    return { id: engine, label: `Mastra（${this.options.workflows[engine]} → ${engine}）` }
  }

  async draftVideoScript(input: DraftVideoScriptInput): Promise<DraftVideoScriptResult> {
    const engine = this.options.engines['video-script']
    const workDir = this.workDirOf(input.idempotencyKey)
    try {
      const inputData: Record<string, unknown> = {
        task: input.prompt,
        timeoutMs: input.timeoutMs,
        outputFormat: 'json',
        jsonSchema: input.outputSchema,
      }
      if (input.image) {
        const [imagePath] = await this.writeImages(engine, workDir, inputData, [
          { name: 'input', image: input.image },
        ])
        inputData.task = `${input.prompt}\n参考图片（本机文件）：${toPromptPath(imagePath ?? '')}`
      }

      const result = await this.runTask(engine, input.idempotencyKey, inputData, input.timeoutMs)
      return {
        draft: parseJsonOutput(engine, result.output),
        engine: result.engine,
        durationMs: result.durationMs,
      }
    } finally {
      await rm(workDir, { recursive: true, force: true })
    }
  }

  async authorVideoComposition(input: AuthorVideoCompositionInput): Promise<void> {
    const engine = this.options.engines['video-composition']
    await this.runTask(
      engine,
      input.idempotencyKey,
      {
        task: input.prompt,
        timeoutMs: input.timeoutMs,
        mode: 'accept-edits',
        cwd: input.workspaceDir,
      },
      input.timeoutMs,
    )
    try {
      await access(input.targetFile)
    } catch (error) {
      throw new IntegrationError(
        CAPABILITY,
        `${engine} 运行完成但没有写出 ${input.targetFile}`,
        false,
        { cause: error },
      )
    }
  }

  async collectIntel(input: CollectIntelInput): Promise<CollectIntelResult> {
    const engine = this.options.engines['intel-collect']
    const result = await this.runTask(
      engine,
      input.idempotencyKey,
      {
        task: buildIntelPrompt(input),
        timeoutMs: input.timeoutMs,
        outputFormat: 'json',
        mode: 'plan',
        webSearch: true,
        jsonSchema: intelJsonSchema(input.maxItems),
      },
      input.timeoutMs,
    )
    const raw = IntelRawResultSchema.safeParse(parseJsonOutput(engine, result.output))
    if (!raw.success) {
      throw new IntegrationError(
        CAPABILITY,
        `${engine} 返回的采集结果不符合要求：${z.prettifyError(raw.error)}`,
        false,
      )
    }
    const documents: CollectedIntelDocument[] = []
    const problems: string[] = []
    raw.data.documents.forEach((item, index) => {
      const parsed = IntelDocumentSchema.safeParse(item)
      if (parsed.success) documents.push(parsed.data)
      else problems.push(`第 ${index + 1} 篇：${z.prettifyError(parsed.error)}`)
    })
    if (raw.data.documents.length > 0 && documents.length === 0) {
      throw new IntegrationError(
        CAPABILITY,
        `${engine} 返回的资料全部不合格：${excerpt(problems.join('；'))}`,
        false,
      )
    }
    if (problems.length > 0) {
      this.logger.warn({
        msg: '丢弃不合格的采集资料',
        runId: input.idempotencyKey,
        dropped: problems.length,
        kept: documents.length,
      })
    }
    return {
      documents: documents.slice(0, input.maxItems),
      engine: result.engine,
      durationMs: result.durationMs,
    }
  }

  async analyzeVideo(input: AnalyzeVideoInput): Promise<StructuredOutputResult> {
    const engine = this.options.engines['video-analysis']
    const workDir = this.workDirOf(input.idempotencyKey)
    try {
      const inputData: Record<string, unknown> = {
        timeoutMs: input.timeoutMs,
        outputFormat: 'json',
        mode: 'plan',
        jsonSchema: input.outputSchema,
      }
      const paths = await this.writeImages(
        engine,
        workDir,
        inputData,
        input.frames.map((image, index) => ({
          name: `frame-${String(index + 1).padStart(2, '0')}`,
          image,
        })),
      )
      inputData.task =
        paths.length > 0
          ? [
              input.prompt,
              '关键帧（本机文件，按时间顺序）：',
              ...paths.map((path, index) => `${index + 1}. ${toPromptPath(path)}`),
            ].join('\n')
          : input.prompt

      const result = await this.runTask(engine, input.idempotencyKey, inputData, input.timeoutMs)
      return {
        output: parseJsonOutput(engine, result.output),
        engine: result.engine,
        durationMs: result.durationMs,
      }
    } finally {
      await rm(workDir, { recursive: true, force: true })
    }
  }

  async assessKnowledgeCandidate(input: AssessKnowledgeInput): Promise<AssessKnowledgeResult> {
    const engine = this.options.engines['knowledge-assess']
    const result = await this.runTask(
      engine,
      input.idempotencyKey,
      {
        task: buildAssessPrompt(input),
        timeoutMs: input.timeoutMs,
        outputFormat: 'json',
        mode: 'plan',
        jsonSchema: ASSESS_JSON_SCHEMA,
      },
      input.timeoutMs,
    )
    const parsed = AssessResultSchema.safeParse(parseJsonOutput(engine, result.output))
    if (!parsed.success) {
      throw new IntegrationError(
        CAPABILITY,
        `${engine} 返回的入库评估不符合要求：${z.prettifyError(parsed.error)}`,
        false,
      )
    }
    return { ...parsed.data, engine: result.engine, durationMs: result.durationMs }
  }

  async collectSocialVideos(input: StructuredTaskInput): Promise<StructuredOutputResult> {
    return this.runWebTask(this.options.engines['intel-social'], input)
  }

  async inferAudiencePersona(input: StructuredTaskInput): Promise<StructuredOutputResult> {
    return this.runWebTask(this.options.engines['audience-persona'], input)
  }

  async summarizeSocialTrends(input: StructuredTaskInput): Promise<StructuredOutputResult> {
    return this.runWebTask(this.options.engines['intel-social-summary'], input)
  }

  /** 问答只依据提示词中的数据，不开启联网搜索 */
  async answerAssistant(input: StructuredTaskInput): Promise<StructuredOutputResult> {
    return this.runStructuredTask(this.options.engines['assistant-chat'], input, false)
  }

  private async runWebTask(
    engine: MastraEngine,
    input: StructuredTaskInput,
  ): Promise<StructuredOutputResult> {
    return this.runStructuredTask(engine, input, true)
  }

  /** 只读模式运行，按调用方的 JSON Schema 返回；结果的业务校验由调用方完成 */
  private async runStructuredTask(
    engine: MastraEngine,
    input: StructuredTaskInput,
    webSearch: boolean,
  ): Promise<StructuredOutputResult> {
    const inputData: Record<string, unknown> = {
      task: input.prompt,
      timeoutMs: input.timeoutMs,
      outputFormat: 'json',
      mode: 'plan',
      jsonSchema: input.outputSchema,
    }
    if (webSearch) inputData.webSearch = true
    const result = await this.runTask(engine, input.idempotencyKey, inputData, input.timeoutMs)
    return {
      output: parseJsonOutput(engine, result.output),
      engine: result.engine,
      durationMs: result.durationMs,
    }
  }

  private workDirOf(idempotencyKey: string): string {
    return join(tmpdir(), 'knowframe-agent', safeDirName(idempotencyKey))
  }

  /**
   * 把图片写入临时目录并返回路径：agy 只能通过提示词中的路径 + addDirs 授权读取，
   * codex 额外通过 images（codex exec -i，至多 10 张，超出时均匀抽取）直接附带图片。
   */
  private async writeImages(
    engine: MastraEngine,
    workDir: string,
    inputData: Record<string, unknown>,
    images: { name: string; image: ImageAsset }[],
  ): Promise<string[]> {
    if (images.length === 0) return []
    await mkdir(workDir, { recursive: true })
    const paths: string[] = []
    for (const { name, image } of images) {
      const path = join(workDir, `${name}.${image.extension}`)
      await writeFile(path, image.bytes)
      paths.push(path)
    }
    // 超出上限的图片仍在提示词中列出路径，codex 可在只读沙箱中自行打开
    if (engine === 'codex') inputData.images = sampleEvenly(paths, MAX_CODEX_IMAGES)
    else inputData.addDirs = [workDir]
    return paths
  }

  /**
   * 以 runId 为幂等键执行一次 workflow：已存在的运行直接复用（成功则返回结果，进行中则继续轮询），
   * 不存在时才创建并启动，保证队列重试不会重复调用 CLI。
   */
  private async runTask(
    engine: MastraEngine,
    runId: string,
    inputData: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<CliTaskResult> {
    const workflowId = this.options.workflows[engine]
    const deadline = Date.now() + timeoutMs + this.timeoutGraceMs
    const existing = await this.getRun(engine, runId)
    if (!existing) {
      await this.createRun(engine, runId)
      await this.startRun(engine, runId, inputData)
      this.logger.log({ msg: 'Mastra workflow 运行已启动', workflowId, runId })
    } else if (existing.status === 'pending') {
      // 上次创建后未能启动（进程中断或启动请求失败），补发启动
      await this.startRun(engine, runId, inputData)
      this.logger.log({ msg: 'Mastra workflow 运行补发启动', workflowId, runId })
    } else if (!IN_PROGRESS_STATUSES.has(existing.status)) {
      return this.finish(workflowId, runId, existing)
    } else {
      this.logger.log({ msg: '复用进行中的 Mastra workflow 运行', workflowId, runId })
    }

    for (;;) {
      const remaining = deadline - Date.now()
      if (remaining <= 0) {
        await this.cancelRun(engine, runId)
        throw new IntegrationError(
          CAPABILITY,
          `Mastra workflow ${workflowId} 运行 ${runId} 超时（${timeoutMs}ms），已请求取消`,
          false,
        )
      }
      await sleep(Math.min(this.options.pollIntervalMs, remaining))
      const run = await this.getRun(engine, runId)
      if (!run) {
        // Mastra 使用内存存储时重启会丢失运行记录，重试会重新创建运行
        throw new IntegrationError(CAPABILITY, `Mastra 找不到运行 ${runId}，可能已重启`, true)
      }
      if (!IN_PROGRESS_STATUSES.has(run.status)) return this.finish(workflowId, runId, run)
    }
  }

  private finish(workflowId: string, runId: string, run: RunState): CliTaskResult {
    if (run.status !== 'success') {
      throw new IntegrationError(
        CAPABILITY,
        `Mastra workflow ${workflowId} 运行 ${runId} 未成功（${run.status}）：${excerpt(errorMessage(run.error))}`,
        false,
      )
    }
    const result = CliTaskResultSchema.safeParse(run.result)
    if (!result.success) {
      throw new IntegrationError(
        CAPABILITY,
        `Mastra workflow 返回格式不符合预期：${z.prettifyError(result.error)}`,
        false,
      )
    }
    this.logger.log({
      msg: 'Mastra workflow 运行完成',
      workflowId,
      runId,
      engine: result.data.engine,
      durationMs: result.data.durationMs,
    })
    return result.data
  }

  private async getRun(engine: MastraEngine, runId: string): Promise<RunState | null> {
    const raw = await this.request(
      engine,
      'GET',
      `/runs/${encodeURIComponent(runId)}?fields=result,error`,
      undefined,
      true,
    )
    if (raw === null) return null
    const parsed = RunStateSchema.safeParse(raw)
    if (!parsed.success) {
      throw new IntegrationError(
        CAPABILITY,
        `Mastra 运行状态格式不符合预期：${z.prettifyError(parsed.error)}`,
        false,
      )
    }
    return parsed.data
  }

  private async createRun(engine: MastraEngine, runId: string): Promise<void> {
    await this.request(engine, 'POST', `/create-run?runId=${encodeURIComponent(runId)}`, {})
  }

  private async startRun(
    engine: MastraEngine,
    runId: string,
    inputData: Record<string, unknown>,
  ): Promise<void> {
    await this.request(engine, 'POST', `/start?runId=${encodeURIComponent(runId)}`, { inputData })
  }

  private async cancelRun(engine: MastraEngine, runId: string): Promise<void> {
    try {
      await this.request(engine, 'POST', `/runs/${encodeURIComponent(runId)}/cancel`, {})
    } catch (error) {
      this.logger.warn({ msg: '取消 Mastra workflow 运行失败', runId, error: errorMessage(error) })
    }
  }

  /** allowNotFound 时 404 返回 null；其他情况下 404 说明 workflow 不存在 */
  private async request(
    engine: MastraEngine,
    method: HttpMethod,
    path: string,
    body?: Record<string, unknown>,
    allowNotFound = false,
  ): Promise<unknown> {
    const workflowId = this.options.workflows[engine]
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (this.options.apiKey) headers.Authorization = `Bearer ${this.options.apiKey}`

    let response: Response
    try {
      response = await fetch(`${this.apiBase}/${encodeURIComponent(workflowId)}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.options.requestTimeoutMs),
      })
    } catch (error) {
      const message =
        errorName(error) === 'TimeoutError'
          ? `Mastra 请求超时（${this.options.requestTimeoutMs}ms）`
          : `无法连接 Mastra：${describeNetworkError(error)}`
      throw new IntegrationError(CAPABILITY, message, true, { cause: error })
    }

    if (response.status === 404 && allowNotFound) return null
    if (!response.ok) {
      const detail = (await response.text().catch(() => '')).slice(0, 200)
      if (response.status === 404) {
        throw new IntegrationError(
          CAPABILITY,
          `Mastra 中没有 workflow ${workflowId}，请检查 ${WORKFLOW_ENV_VARS[engine]}：${detail}`,
          false,
        )
      }
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500
      throw new IntegrationError(
        CAPABILITY,
        `Mastra 返回 HTTP ${response.status}：${detail}`,
        retryable,
      )
    }

    try {
      return await response.json()
    } catch (error) {
      throw new IntegrationError(CAPABILITY, 'Mastra 返回的不是合法 JSON', true, { cause: error })
    }
  }
}
