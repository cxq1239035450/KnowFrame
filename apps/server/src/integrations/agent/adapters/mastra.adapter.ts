/**
 * @file Agent Mastra 适配器
 * @description 通过 Mastra HTTP API 驱动承接本机 CLI 的 workflow（agy-task / codex-task），按能力选择执行引擎并委托 mastra/ 子模块完成 HTTP 幂等运行协议、CLI 输出解析与领域提示词组装；本文件专注协调各 AgentPort 能力的临时目录、图片落盘、边做边交与成图回收生命周期。
 */
import { access, mkdir, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { Logger } from '@nestjs/common'
import { z } from 'zod'
import { removeTempDir } from '@utils/temp-dir.util'
import { IntegrationError } from '../../integration.error'
import type { EngineInfo, ImageAsset } from '../../integration.types'
import type {
  AgentCapability,
  AgentPort,
  AnalyzeVideoInput,
  AssessKnowledgeInput,
  AssessKnowledgeResult,
  AuthorVideoCompositionInput,
  CollectIntelInput,
  CollectIntelResult,
  DraftVideoScriptInput,
  DraftVideoScriptResult,
  GenerateCharacterSheetInput,
  GenerateCharacterSheetResult,
  GenerateMaterialImageInput,
  GenerateMaterialImageResult,
  GenerateProductViewsInput,
  GenerateProductViewsResult,
  ProposeMaterialNeedsInput,
  ProposeMaterialNeedsResult,
  StructuredOutputResult,
  StructuredTaskInput,
} from '../agent.port'
import {
  buildMaterialImagePrompt,
  buildMaterialNeedsPrompt,
  MATERIAL_BASE_IMAGE_LABEL,
  materialNeedsJsonSchema,
  parseMaterialNeeds,
} from './material-prompts'
import {
  AGY_INLINE_TASK_MAX_CHARS,
  agyCommandDenied,
  agyConversationId,
  CAPABILITY,
  errorMessage,
  type MastraEngine,
  parseAgyJsonOutput,
  parseCodexJsonOutput,
  parseJsonOutput,
  safeDirName,
  sampleEvenly,
  taskFilePointer,
  toPromptPath,
} from './mastra/mastra-output'
import {
  ASSESS_JSON_SCHEMA,
  AssessResultSchema,
  buildAssessPrompt,
  buildCharacterSheetPrompt,
  buildIntelPrompt,
  buildProductViewsPrompt,
  CHARACTER_SHEET_TEXT,
  type ImageReference,
  type ImageTaskText,
  intelJsonSchema,
  MATERIAL_IMAGE_TEXT,
  MAX_CHARACTER_REFERENCES,
  parseIntelDocuments,
  PRODUCT_SHEET_JSON_SCHEMA,
  PRODUCT_SHEET_TEXT,
  ProductSheetPathSchema,
} from './mastra/mastra-prompts'
import { type CliTaskResult, MastraWorkflowClient } from './mastra/mastra-workflow-client'
import {
  PARTIAL_ITEMS_FILE_NAME,
  partialItemsInstruction,
  PartialItemsReader,
} from './partial-items-file'
import { readProductSheet, SHEET_FILE_NAME } from './product-sheet-files'

export {
  AGY_INLINE_TASK_MAX_CHARS,
  agyConversationId,
  buildCharacterSheetPrompt,
  buildProductViewsPrompt,
  type MastraEngine,
  parseAgyJsonOutput,
  parseCodexJsonOutput,
  sampleEvenly,
}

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
  /** agy 会话根目录。只允许读取本次 CLI 信封所指的会话子目录。 */
  imageOutputDirs?: string[]
}

/** codex-task 的 images 最多 10 张 */
const MAX_CODEX_IMAGES = 10

export class MastraAgentAdapter implements AgentPort {
  readonly engine: EngineInfo
  private readonly logger = new Logger(MastraAgentAdapter.name)
  private readonly client: MastraWorkflowClient

  constructor(private readonly options: MastraAgentAdapterOptions) {
    const workflow = options.workflows[options.defaultEngine]
    this.engine = { id: 'mastra', label: `Mastra（${workflow} → ${options.defaultEngine}）` }
    this.client = new MastraWorkflowClient(options, this.logger)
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
      await this.removeWorkDir(workDir)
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
    const { documents, problems } = parseIntelDocuments(
      engine,
      parseJsonOutput(engine, result.output),
    )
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
      await this.removeWorkDir(workDir)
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

  async profileEnterprise(input: StructuredTaskInput): Promise<StructuredOutputResult> {
    return this.runWebTask(this.options.engines['enterprise-profile'], input)
  }

  /** 审核问题都在提示词中，不需要联网 */
  async summarizeReviewLessons(input: StructuredTaskInput): Promise<StructuredOutputResult> {
    return this.runStructuredTask(this.options.engines['review-lessons'], input, false)
  }

  async generateProductViews(
    input: GenerateProductViewsInput,
  ): Promise<GenerateProductViewsResult> {
    const references: ImageReference[] = []
    if (input.productImage) {
      references.push({ label: '用户上传的产品照片', name: 'product', image: input.productImage })
    }
    if (input.previousSheet) {
      references.push({ label: '当前设定图', name: 'previous-sheet', image: input.previousSheet })
    }
    return this.generateImageFile(
      this.options.engines['product-views'],
      input,
      references,
      (workDir, paths, engine) => buildProductViewsPrompt(input, workDir, paths, engine),
      PRODUCT_SHEET_TEXT,
    )
  }

  async generateCharacterSheet(
    input: GenerateCharacterSheetInput,
  ): Promise<GenerateCharacterSheetResult> {
    const references: ImageReference[] = input.referenceImages
      .slice(0, MAX_CHARACTER_REFERENCES)
      .map((image, index) => ({
        label: `角色参考图 ${index + 1}`,
        name: `reference-${index + 1}` as const,
        image,
      }))
    if (input.previousSheet) {
      references.push({ label: '当前设定图', name: 'previous-sheet', image: input.previousSheet })
    }
    return this.generateImageFile(
      this.options.engines['product-views'],
      input,
      references,
      (workDir, paths, engine) => buildCharacterSheetPrompt(input, workDir, paths, engine),
      CHARACTER_SHEET_TEXT,
    )
  }

  async proposeMaterialNeeds(
    input: ProposeMaterialNeedsInput,
  ): Promise<ProposeMaterialNeedsResult> {
    const engine = this.options.engines['video-script']
    const result = await this.runStructuredTask(
      engine,
      {
        idempotencyKey: input.idempotencyKey,
        prompt: buildMaterialNeedsPrompt(input),
        outputSchema: materialNeedsJsonSchema(input.maxItems),
        timeoutMs: input.timeoutMs,
      },
      false,
    )
    const parsed = parseMaterialNeeds(result.output, input.maxItems)
    if (!parsed) {
      throw new IntegrationError(CAPABILITY, `${engine} 返回的素材需求不符合要求`, false)
    }
    if (parsed.dropped.length > 0) {
      this.logger.warn({
        msg: '丢弃不合格的素材需求',
        runId: input.idempotencyKey,
        dropped: parsed.dropped.length,
        kept: parsed.items.length,
      })
    }
    return { items: parsed.items, engine: result.engine, durationMs: result.durationMs }
  }

  async generateMaterialImage(
    input: GenerateMaterialImageInput,
  ): Promise<GenerateMaterialImageResult> {
    const references: ImageReference[] = [
      ...(input.refine
        ? [
            {
              label: MATERIAL_BASE_IMAGE_LABEL,
              name: 'base-image' as const,
              image: input.refine.baseImage,
            },
          ]
        : []),
      ...input.references.map(ref => ({
        label: ref.label,
        name: ref.kind === 'sheet' ? ('previous-sheet' as const) : ('product' as const),
        image: ref.image,
      })),
    ]
    return this.generateImageFile(
      this.options.engines['product-views'],
      input,
      references,
      (workDir, paths, engine) =>
        buildMaterialImagePrompt(
          input,
          paths,
          engine,
          `${toPromptPath(workDir)}/${SHEET_FILE_NAME}.png`,
        ),
      MATERIAL_IMAGE_TEXT,
    )
  }

  private async generateImageFile(
    engine: MastraEngine,
    input: { idempotencyKey: string; timeoutMs: number },
    references: ImageReference[],
    buildTask: (
      workDir: string,
      paths: { label: string; path: string }[],
      engine: MastraEngine,
    ) => string,
    text: ImageTaskText,
  ): Promise<{ image: ImageAsset; engine: string; durationMs: number }> {
    const workDir = this.workDirOf(input.idempotencyKey)
    try {
      await mkdir(workDir, { recursive: true })
      const inputData: Record<string, unknown> = {
        timeoutMs: input.timeoutMs,
        outputFormat: 'json',
        mode: 'accept-edits',
        cwd: workDir,
        jsonSchema: PRODUCT_SHEET_JSON_SCHEMA,
      }
      // 不同的参考图使用相同文件名时只保留第一张，避免互相覆盖
      const unique = references.filter(
        (ref, index) => references.findIndex(other => other.name === ref.name) === index,
      )
      const paths = await this.writeImages(engine, workDir, inputData, unique)
      inputData.task = buildTask(
        workDir,
        unique.map((ref, index) => ({ label: ref.label, path: toPromptPath(paths[index] ?? '') })),
        engine,
      )

      const result = await this.runTask(engine, input.idempotencyKey, inputData, input.timeoutMs)
      let reported: string | null | undefined
      let parseError: IntegrationError | undefined
      try {
        const parsed = ProductSheetPathSchema.safeParse(parseJsonOutput(engine, result.output))
        if (!parsed.success) {
          throw new IntegrationError(
            CAPABILITY,
            `${engine} 返回的${text.subject}结果不符合要求：${z.prettifyError(parsed.error)}`,
            false,
          )
        }
        reported = parsed.data.image
      } catch (error) {
        // agy 生图耗时很长，最后一条回复常是进度说明而不是 JSON，但图片已经写进会话目录，不应整轮作废
        if (engine !== 'agy' || !(error instanceof IntegrationError)) throw error
        parseError = error
      }
      const conversationId = engine === 'agy' ? agyConversationId(result.output) : undefined
      const image = await readProductSheet(
        workDir,
        reported,
        conversationId,
        this.options.imageOutputDirs,
      )
      if (!image) {
        if (engine === 'agy' && agyCommandDenied(result.output)) {
          throw new IntegrationError(CAPABILITY, text.denied, false)
        }
        throw (
          parseError ??
          new IntegrationError(CAPABILITY, `${engine} 没有生成可读取的${text.subject}`, false)
        )
      }
      if (parseError) {
        this.logger.warn({ msg: text.recovered, runId: input.idempotencyKey })
      }
      return { image, engine: result.engine, durationMs: result.durationMs }
    } finally {
      await this.removeWorkDir(workDir)
    }
  }

  private async runWebTask(
    engine: MastraEngine,
    input: StructuredTaskInput,
  ): Promise<StructuredOutputResult> {
    return this.runStructuredTask(engine, input, true)
  }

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
    const result = input.onPartialItems
      ? await this.runWithPartialItems(engine, input, inputData, input.onPartialItems)
      : await this.runTask(engine, input.idempotencyKey, inputData, input.timeoutMs)
    return {
      output: parseJsonOutput(engine, result.output),
      engine: result.engine,
      durationMs: result.durationMs,
    }
  }

  private async runWithPartialItems(
    engine: MastraEngine,
    input: StructuredTaskInput,
    inputData: Record<string, unknown>,
    onPartialItems: (items: Record<string, unknown>[]) => Promise<void>,
  ): Promise<CliTaskResult> {
    if (engine !== 'codex') {
      return this.runTask(engine, input.idempotencyKey, inputData, input.timeoutMs)
    }
    const dir = join(tmpdir(), 'knowframe-agent-partial', safeDirName(input.idempotencyKey))
    await mkdir(dir, { recursive: true })
    const reader = new PartialItemsReader(join(dir, PARTIAL_ITEMS_FILE_NAME), onPartialItems)
    const drain = async (final = false): Promise<void> => {
      try {
        await reader.drain(final)
      } catch (error) {
        this.logger.warn({
          msg: '交付 Agent 中途结果失败',
          runId: input.idempotencyKey,
          error: errorMessage(error),
        })
      }
    }
    try {
      return await this.runTask(
        engine,
        input.idempotencyKey,
        {
          ...inputData,
          task: `${input.prompt}\n${partialItemsInstruction()}`,
          mode: 'accept-edits',
          cwd: dir,
        },
        input.timeoutMs,
        drain,
      )
    } finally {
      await drain(true)
      await this.removeWorkDir(dir)
    }
  }

  private async removeWorkDir(dir: string): Promise<void> {
    if (!(await removeTempDir(dir))) this.logger.warn({ msg: 'Agent 临时目录清理失败', dir })
  }

  private workDirOf(idempotencyKey: string): string {
    return join(tmpdir(), 'knowframe-agent', safeDirName(idempotencyKey))
  }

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
    if (engine === 'codex') inputData.images = sampleEvenly(paths, MAX_CODEX_IMAGES)
    else inputData.addDirs = [workDir]
    return paths
  }

  private async runTask(
    engine: MastraEngine,
    runId: string,
    inputData: Record<string, unknown>,
    timeoutMs: number,
    onPoll?: () => Promise<void>,
  ): Promise<CliTaskResult> {
    const taskDir = join(tmpdir(), 'knowframe-agent-task', safeDirName(runId))
    try {
      const prepared = await this.moveLongTaskToFile(engine, taskDir, inputData)
      return await this.client.runWorkflow(engine, runId, prepared, timeoutMs, onPoll)
    } finally {
      await this.removeWorkDir(taskDir)
    }
  }

  private async moveLongTaskToFile(
    engine: MastraEngine,
    taskDir: string,
    inputData: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const { task } = inputData
    if (engine !== 'agy' || typeof task !== 'string' || task.length <= AGY_INLINE_TASK_MAX_CHARS) {
      return inputData
    }
    await mkdir(taskDir, { recursive: true })
    const path = join(taskDir, 'task.md')
    await writeFile(path, task, 'utf8')
    const addDirs = Array.isArray(inputData.addDirs) ? (inputData.addDirs as unknown[]) : []
    return {
      ...inputData,
      task: taskFilePointer(toPromptPath(path)),
      addDirs: [...addDirs, taskDir],
    }
  }
}
