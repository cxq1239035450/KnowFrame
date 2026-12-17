/**
 * @file Mastra CLI 输出与临时任务辅助函数
 * @description 解析 agy JSON 信封与 codex 结构化输出、提取本次 CLI 信封的会话标识与拒绝命令状态，并提供 Windows 超长提示词转文件、路径规范化与图片均匀抽样纯函数。
 */
import { z } from 'zod'
import { IntegrationError } from '../../../integration.error'

/** Mastra 中执行 Agent 任务的 CLI */
export type MastraEngine = 'agy' | 'codex'

export const CAPABILITY = 'agent'
export const EXCERPT_LENGTH = 300

/**
 * agy 只能从命令行参数（--print）接收提示词，而 Windows 整条命令行最长 32767 个字符（含转义），
 * 超长会以 spawn ENAMETOOLONG 失败；超过该长度的提示词改为写入本机文件，只把文件路径交给 agy。
 */
export const AGY_INLINE_TASK_MAX_CHARS = 8_000

export function taskFilePointer(path: string): string {
  return [
    `本次任务的完整说明较长，已保存为本机 UTF-8 文本文件：${path}`,
    '禁止使用终端命令读取任务。请先用文件读取工具完整读取该文件（内容较长时分段读完，不要只读开头），再严格按照文件中的全部要求完成任务，并按其中要求的格式输出。',
    '该文件只用于传递任务说明，不要修改或删除它。',
  ].join('\n')
}

/** agy 以 --output-format json 运行时打印的结果信封 */
const AgyEnvelopeSchema = z.object({
  status: z.string().nullish(),
  response: z.unknown().optional(),
  structured_output: z.unknown().optional(),
  conversation_id: z.unknown().optional(),
  // 不同任务都可能遇到操作被拒，不能由此推断运行模式。
  denied_actions: z
    .array(z.object({ action: z.string().nullish(), display_name: z.string().nullish() }))
    .nullish()
    .catch(null),
})

/** fetch 超时抛出的是 DOMException，跨 realm 时 instanceof Error 不成立，按 name 判断 */
export function errorName(error: unknown): string | undefined {
  return typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    typeof error.name === 'string'
    ? error.name
    : undefined
}

export function errorMessage(error: unknown): string {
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

export function excerpt(text: string): string {
  return text.slice(0, EXCERPT_LENGTH)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stripFence(text: string): string {
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(text.trim())
  return match?.[1] ?? text
}

/** 没有结构化结果时的说明：回复摘录，以及 agy 被拒绝执行的操作 */
function missingResultDetail(
  envelope: z.infer<typeof AgyEnvelopeSchema>,
  response: string,
): string {
  const denied = [
    ...new Set(
      (envelope.denied_actions ?? [])
        .map(item => item.display_name || item.action)
        .filter((name): name is string => Boolean(name)),
    ),
  ]
  const reply = excerpt(response).trim() || '空回复'
  return denied.length > 0 ? `${reply}（agy 被拒绝的操作：${denied.join('、')}）` : reply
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
      throw new IntegrationError(
        CAPABILITY,
        `agy 未返回结构化结果：${missingResultDetail(envelope, response)}`,
        false,
        { cause: error },
      )
    }
    if (isPlainObject(draft)) return draft
  }
  throw new IntegrationError(
    CAPABILITY,
    `agy 未返回结构化结果：${missingResultDetail(envelope, response)}`,
    false,
  )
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

export function parseJsonOutput(engine: MastraEngine, output: string): Record<string, unknown> {
  return engine === 'codex' ? parseCodexJsonOutput(output) : parseAgyJsonOutput(output)
}

/** 幂等键可能包含路径不允许的字符，用作临时目录名前先替换 */
export function safeDirName(key: string): string {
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

export function toPromptPath(path: string): string {
  return path.replaceAll('\\', '/')
}

function agyEnvelope(output: string): z.infer<typeof AgyEnvelopeSchema> | undefined {
  let raw: unknown
  try {
    raw = JSON.parse(output)
  } catch {
    return undefined
  }
  const parsed = AgyEnvelopeSchema.safeParse(raw)
  return parsed.success ? parsed.data : undefined
}

export function agyCommandDenied(output: string): boolean {
  return (
    agyEnvelope(output)?.denied_actions?.some(
      item =>
        item.action?.toLowerCase() === 'command' ||
        /^(bash|powershell)$/i.test(item.display_name ?? ''),
    ) ?? false
  )
}

/** 会话标识只取自本次 CLI 信封，禁止把模型写出的路径当作会话标识。 */
export function agyConversationId(output: string): string | undefined {
  const id = agyEnvelope(output)?.conversation_id
  return typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id) ? id : undefined
}
