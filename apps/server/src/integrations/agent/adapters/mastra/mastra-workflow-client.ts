/**
 * @file Mastra Workflow HTTP 客户端
 * @description 封装 Mastra workflow 的幂等运行协议（查询已有运行、创建并启动、按间隔轮询、超时取消、错误可重试分类与结构化日志）。
 */
import { setTimeout as sleep } from 'timers/promises'
import type { Logger } from '@nestjs/common'
import { markAgentRun } from '@common/agent-trace/agent-attempt'
import { z } from 'zod'
import { describeNetworkError, IntegrationError } from '../../../integration.error'
import { CAPABILITY, errorMessage, errorName, excerpt, type MastraEngine } from './mastra-output'

const DEFAULT_TIMEOUT_GRACE_MS = 60_000
const IN_PROGRESS_STATUSES = new Set(['running', 'pending'])

const WORKFLOW_ENV_VARS: Record<MastraEngine, string> = {
  agy: 'MASTRA_AGY_WORKFLOW_ID',
  codex: 'MASTRA_CODEX_WORKFLOW_ID',
}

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
export type CliTaskResult = z.infer<typeof CliTaskResultSchema>

type HttpMethod = 'GET' | 'POST'

export interface MastraWorkflowClientOptions {
  apiUrl: string
  apiKey?: string
  workflows: Record<MastraEngine, string>
  requestTimeoutMs: number
  pollIntervalMs: number
  timeoutGraceMs?: number
}

export class MastraWorkflowClient {
  private readonly apiBase: string
  private readonly timeoutGraceMs: number

  constructor(
    private readonly options: MastraWorkflowClientOptions,
    private readonly logger: Logger,
  ) {
    this.apiBase = `${options.apiUrl.replace(/\/+$/, '')}/api/workflows`
    this.timeoutGraceMs = options.timeoutGraceMs ?? DEFAULT_TIMEOUT_GRACE_MS
  }

  /**
   * 以 runId 为幂等键执行一次 workflow：已存在的运行直接复用（成功则返回结果，进行中则继续轮询），
   * 不存在时才创建并启动，保证队列重试不会重复调用 CLI。
   */
  async runWorkflow(
    engine: MastraEngine,
    runId: string,
    inputData: Record<string, unknown>,
    timeoutMs: number,
    onPoll?: () => Promise<void>,
  ): Promise<CliTaskResult> {
    const workflowId = this.options.workflows[engine]
    const deadline = Date.now() + timeoutMs + this.timeoutGraceMs
    const existing = await this.getRun(engine, runId)
    markAgentRun(runId, existing !== null && existing.status !== 'pending')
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
      await onPoll?.()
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
