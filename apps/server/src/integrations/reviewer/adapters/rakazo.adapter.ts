/**
 * @file bot 校验 Rakazo 适配器
 * @description 通过 Rakazo bot API 创建并轮询校验任务（支持幂等键内存复用、追问补发、429 Retry-After 退避与口令不符重建）；评分提示词与评分表解析委托 rakazo-scorecard 子模块。
 */
import { setTimeout as sleep } from 'timers/promises'
import { Logger } from '@nestjs/common'
import type { Scorecard, ScorecardSubject } from '@knowframe/shared'
import { z } from 'zod'
import { describeNetworkError, IntegrationError } from '../../integration.error'
import type { EngineInfo } from '../../integration.types'
import type { ReviewInput, ReviewResult, ReviewerPort } from '../reviewer.port'
import {
  buildReviewPrompt,
  CAPABILITY,
  excerpt,
  extractLastJsonObject,
  FOLLOW_UP_PROMPT,
  parseRetryAfter,
  reviewTokenOf,
  toScorecard,
} from './rakazo/rakazo-scorecard'

export { extractLastJsonObject, parseRetryAfter, reviewTokenOf }

export interface RakazoReviewerAdapterOptions {
  url: string
  apiKey: string
  /** 每类校验对象使用的 bot（名称或 id） */
  bots: Record<ScorecardSubject, string>
  requestTimeoutMs: number
  pollIntervalMs: number
}

/** 进程内记住的幂等键数量上限，超出后淘汰最早的记录 */
const MAX_TRACKED_TASKS = 500
/** 追问最多补发的次数 */
const MAX_FOLLOW_UPS = 1
/** 未给出 Retry-After 时，限流后等待的时间 */
const DEFAULT_RETRY_AFTER_MS = 60_000
/** 评分表口令不一致时，在同一次调用内重建任务的次数 */
const MAX_MISMATCH_RETRIES = 1

const TaskSchema = z.object({
  id: z.string().min(1),
  status: z.string(),
  output: z.string().nullish(),
  question: z.string().nullish(),
  error: z.string().nullish(),
})
type RakazoTask = z.infer<typeof TaskSchema>

const ModelListSchema = z.object({
  data: z.array(z.object({ id: z.string(), name: z.string().nullish() }).loose()),
})
export type RakazoBot = { id: string; name: string | null }

type HttpMethod = 'GET' | 'POST'

/** bot 回传的口令与本次校验不符 */
class ReviewMismatchError extends IntegrationError {
  constructor(message: string) {
    super(CAPABILITY, message, true)
  }
}

/** 带 HTTP 状态的 Rakazo 错误，轮询时据此识别限流 */
class RakazoHttpError extends IntegrationError {
  constructor(
    message: string,
    retryable: boolean,
    readonly status: number,
    readonly retryAfterMs: number | null,
  ) {
    super(CAPABILITY, message, retryable)
  }
}

function errorName(error: unknown): string | undefined {
  return typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    typeof error.name === 'string'
    ? error.name
    : undefined
}

interface TrackedTask {
  taskId: string
  followUps: number
}

export class RakazoReviewerAdapter implements ReviewerPort {
  readonly engine: EngineInfo
  private readonly logger = new Logger(RakazoReviewerAdapter.name)
  private readonly apiBase: string
  private readonly tasks = new Map<string, TrackedTask>()
  private readonly inFlight = new Map<string, Promise<ReviewResult>>()

  constructor(private readonly options: RakazoReviewerAdapterOptions) {
    this.apiBase = `${options.url.replace(/\/+$/, '')}/api/v1`
    this.engine = { id: 'rakazo', label: `Rakazo（${new URL(options.url).host}）` }
  }

  reviewerOf(subject: ScorecardSubject): EngineInfo {
    const bot = this.options.bots[subject]
    return { id: bot, label: `Rakazo · ${bot}` }
  }

  /** 列出当前 API Key 可用的 bot（只读，用于检查配置） */
  async listBots(): Promise<RakazoBot[]> {
    const raw = await this.request('GET', '/models')
    const parsed = ModelListSchema.safeParse(raw)
    if (!parsed.success) {
      throw new IntegrationError(
        CAPABILITY,
        `Rakazo bot 列表格式不符合预期：${excerpt(z.prettifyError(parsed.error))}`,
        false,
      )
    }
    return parsed.data.data.map(m => ({ id: m.id, name: m.name ?? null }))
  }

  review(input: ReviewInput): Promise<ReviewResult> {
    const running = this.inFlight.get(input.idempotencyKey)
    if (running) return running
    const promise = this.runReview(input).finally(() => {
      this.inFlight.delete(input.idempotencyKey)
    })
    this.inFlight.set(input.idempotencyKey, promise)
    return promise
  }

  private async runReview(input: ReviewInput): Promise<ReviewResult> {
    const startedAt = Date.now()
    for (let round = 0; ; round += 1) {
      try {
        return await this.runTask(input, startedAt)
      } catch (error) {
        if (!(error instanceof ReviewMismatchError) || round >= MAX_MISMATCH_RETRIES) throw error
      }
    }
  }

  private async runTask(input: ReviewInput, startedAt: number): Promise<ReviewResult> {
    const deadline = startedAt + input.timeoutMs
    const bot = this.options.bots[input.subject]
    const key = input.idempotencyKey
    const log = { subject: input.subject, bot, idempotencyKey: key }

    let task: RakazoTask | null = null
    const tracked = this.tasks.get(key)
    if (tracked) {
      task = await this.getTask(tracked.taskId)
      if (task) this.logger.log({ msg: '复用已创建的 Rakazo 任务', ...log, taskId: task.id })
      else this.tasks.delete(key)
    }
    if (!task) {
      task = await this.createTask(bot, buildReviewPrompt(input))
      this.track(key, { taskId: task.id, followUps: 0 })
      this.logger.log({ msg: 'Rakazo 校验任务已创建', ...log, taskId: task.id })
    }

    for (;;) {
      const state = this.tasks.get(key) ?? { taskId: task.id, followUps: 0 }
      switch (task.status) {
        case 'completed':
          return this.complete(input, task, startedAt)
        case 'failed':
          this.tasks.delete(key)
          throw new IntegrationError(
            CAPABILITY,
            `Rakazo 任务 ${task.id} 失败：${excerpt(task.error ?? '未知错误')}`,
            true,
          )
        case 'cancelled':
          this.tasks.delete(key)
          throw new IntegrationError(
            CAPABILITY,
            `Rakazo 任务 ${task.id} 已被取消：${excerpt(task.error ?? '')}`,
            false,
          )
        case 'needs_input': {
          if (state.followUps >= MAX_FOLLOW_UPS) {
            this.tasks.delete(key)
            throw new IntegrationError(
              CAPABILITY,
              `bot「${bot}」坚持追问，无法完成校验：${excerpt(task.question ?? '')}`,
              false,
            )
          }
          task = await this.sendMessage(task.id, FOLLOW_UP_PROMPT)
          this.track(key, { taskId: task.id, followUps: state.followUps + 1 })
          this.logger.log({ msg: 'Rakazo bot 追问，已补发说明', ...log, taskId: task.id })
          continue
        }
      }

      const remaining = deadline - Date.now()
      if (remaining <= 0) {
        // Rakazo 没有取消接口；保留任务记录，重试时继续等待同一个任务
        throw new IntegrationError(
          CAPABILITY,
          `Rakazo 任务 ${task.id} 超时（${input.timeoutMs}ms）仍未完成`,
          true,
        )
      }
      await sleep(Math.min(this.options.pollIntervalMs, remaining))
      task = await this.pollTask(task, deadline)
    }
  }

  /** 轮询时遇到限流按 Retry-After 等待后继续，不中断长时间的校验 */
  private async pollTask(current: RakazoTask, deadline: number): Promise<RakazoTask> {
    try {
      const next = await this.getTask(current.id)
      if (!next) {
        throw new IntegrationError(CAPABILITY, `Rakazo 找不到任务 ${current.id}`, true)
      }
      return next
    } catch (error) {
      if (!(error instanceof RakazoHttpError) || error.status !== 429) throw error
      const wait = Math.min(
        Math.max(error.retryAfterMs ?? DEFAULT_RETRY_AFTER_MS, this.options.pollIntervalMs),
        Math.max(0, deadline - Date.now()),
      )
      this.logger.warn({ msg: 'Rakazo 限流，稍后继续轮询', taskId: current.id, waitMs: wait })
      await sleep(wait)
      return current
    }
  }

  private complete(input: ReviewInput, task: RakazoTask, startedAt: number): ReviewResult {
    const output = task.output ?? ''
    const raw = extractLastJsonObject(output)
    if (!raw) {
      this.tasks.delete(input.idempotencyKey)
      throw new IntegrationError(
        CAPABILITY,
        `Rakazo 任务 ${task.id} 的回复中没有 JSON 评分表：${excerpt(output)}`,
        false,
      )
    }
    this.assertOwnScorecard(input, task, raw)
    let scorecard: Scorecard
    try {
      scorecard = toScorecard(raw, input, this.reviewerOf(input.subject), new Date().toISOString())
    } catch (error) {
      this.tasks.delete(input.idempotencyKey)
      throw error
    }
    const durationMs = Date.now() - startedAt
    this.logger.log({
      msg: 'Rakazo 校验完成',
      subject: input.subject,
      taskId: task.id,
      verdict: scorecard.verdict,
      score: scorecard.score,
      durationMs,
    })
    return { scorecard, durationMs }
  }

  private assertOwnScorecard(
    input: ReviewInput,
    task: RakazoTask,
    raw: Record<string, unknown>,
  ): void {
    const echoed = raw.reviewToken
    const log = { subject: input.subject, taskId: task.id, idempotencyKey: input.idempotencyKey }
    if (echoed === undefined) {
      this.logger.warn({ msg: 'Rakazo 评分表未带校验口令，无法核对归属', ...log })
      return
    }
    if (echoed === reviewTokenOf(input.idempotencyKey)) return
    this.tasks.delete(input.idempotencyKey)
    this.logger.warn({ msg: 'Rakazo 返回了其他校验材料的评分表，已丢弃并重建任务', ...log })
    throw new ReviewMismatchError(`Rakazo 任务 ${task.id} 返回了其他校验材料的评分表`)
  }

  private track(key: string, task: TrackedTask): void {
    this.tasks.delete(key)
    this.tasks.set(key, task)
    if (this.tasks.size > MAX_TRACKED_TASKS) {
      const oldest = this.tasks.keys().next().value
      if (oldest !== undefined) this.tasks.delete(oldest)
    }
  }

  private async createTask(bot: string, input: string): Promise<RakazoTask> {
    try {
      return this.parseTask(await this.request('POST', '/tasks', { bot, input }))
    } catch (error) {
      if (
        error instanceof RakazoHttpError &&
        (error.status === 404 || (error.status === 400 && /bot/i.test(error.message)))
      ) {
        throw new IntegrationError(
          CAPABILITY,
          `Rakazo 中没有 bot「${bot}」，请先创建（HTTP ${error.status}）`,
          false,
          { cause: error },
        )
      }
      throw error
    }
  }

  private async getTask(taskId: string): Promise<RakazoTask | null> {
    const raw = await this.request('GET', `/tasks/${encodeURIComponent(taskId)}`, undefined, true)
    return raw === null ? null : this.parseTask(raw)
  }

  /** 任务已结束时 Rakazo 会新建任务并返回，后续跟随返回的 id */
  private async sendMessage(taskId: string, input: string): Promise<RakazoTask> {
    return this.parseTask(
      await this.request('POST', `/tasks/${encodeURIComponent(taskId)}/messages`, { input }),
    )
  }

  private parseTask(raw: unknown): RakazoTask {
    const parsed = TaskSchema.safeParse(raw)
    if (!parsed.success) {
      throw new IntegrationError(
        CAPABILITY,
        `Rakazo 任务格式不符合预期：${excerpt(z.prettifyError(parsed.error))}`,
        false,
      )
    }
    return parsed.data
  }

  /** allowNotFound 时 404 返回 null */
  private async request(
    method: HttpMethod,
    path: string,
    body?: Record<string, unknown>,
    allowNotFound = false,
  ): Promise<unknown> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: `Bearer ${this.options.apiKey}`,
    }
    if (body !== undefined) headers['Content-Type'] = 'application/json'

    let response: Response
    try {
      response = await fetch(`${this.apiBase}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.options.requestTimeoutMs),
      })
    } catch (error) {
      const message =
        errorName(error) === 'TimeoutError'
          ? `Rakazo 请求超时（${this.options.requestTimeoutMs}ms）`
          : `无法连接 Rakazo：${describeNetworkError(error)}`
      throw new IntegrationError(CAPABILITY, message, true, { cause: error })
    }

    if (response.status === 404 && allowNotFound) return null
    if (!response.ok) {
      const detail = excerpt(await response.text().catch(() => ''))
      const { status } = response
      if (status === 401 || status === 403) {
        throw new RakazoHttpError(
          `Rakazo 拒绝了请求（HTTP ${status}），请检查 RAKAZO_API_KEY 是否有效`,
          false,
          status,
          null,
        )
      }
      const retryable = status === 408 || status === 429 || status >= 500
      throw new RakazoHttpError(
        `Rakazo 返回 HTTP ${status}：${detail}`,
        retryable,
        status,
        status === 429 ? parseRetryAfter(response.headers.get('Retry-After')) : null,
      )
    }

    try {
      return await response.json()
    } catch (error) {
      throw new IntegrationError(CAPABILITY, 'Rakazo 返回的不是合法 JSON', true, { cause: error })
    }
  }
}
