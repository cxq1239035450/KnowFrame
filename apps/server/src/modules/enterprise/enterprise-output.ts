/**
 * @file 企业画像模块的 Agent 输入输出工具
 * @description 提示词共用的只读工具说明；纯函数：把 Agent 返回的任意值规整为去空白、按字数截断的文字与去空去重、截取条数的文字列表，并定义 Agent 输出仍不可用时抛出的 EnterpriseOutputError（由调用方转为不可重试的队列错误）。
 */

/**
 * 联网任务以只读模式（plan）运行：agy 想用终端命令（如 curl）抓网页会被拒绝，最后返回空回复，
 * 因此提示词明确要求改用联网搜索、网页读取与 crawler-hub 工具
 */
export const READ_ONLY_TOOLS_HINT =
  '当前是只读模式：终端命令（curl、PowerShell、Python 等）会被拒绝，不要运行任何命令，也不要创建或修改文件；需要网页内容时只使用联网搜索、网页读取工具与 crawler-hub 网页抓取工具。'

export class EnterpriseOutputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EnterpriseOutputError'
  }
}

/** 非字符串按空字符串处理；按字符（而不是 UTF-16 码元）截断 */
export function clipText(value: unknown, maxChars: number): string {
  if (typeof value !== 'string') return ''
  return Array.from(value.replace(/\s+/g, ' ').trim()).slice(0, maxChars).join('').trim()
}

export function cleanTextList(value: unknown, maxChars: number, maxItems: number): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of value) {
    const text = clipText(item, maxChars)
    const key = text.toLowerCase()
    if (!text || seen.has(key)) continue
    seen.add(key)
    result.push(text)
  }
  return result.slice(0, maxItems)
}
