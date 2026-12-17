/**
 * @file Agent 边做边交的条目文件
 * @description Agent 在工作目录里每确认一条结果就追加一行 JSON；适配器在轮询运行状态时读取新增的完整行交给调用方，运行中断时已交出的条目不会丢失。只解析 JSON，不做业务校验；文件不存在、行不完整或不是 JSON 时跳过，不影响运行本身。
 */
import { readFile } from 'fs/promises'

export const PARTIAL_ITEMS_FILE_NAME = 'partial-items.jsonl'

/** 追加在提示词末尾的边做边交说明；与前文“不要创建或修改文件”的要求冲突时以这里为准 */
export function partialItemsInstruction(fileName: string = PARTIAL_ITEMS_FILE_NAME): string {
  return [
    '',
    '## 边找边交（必须执行）',
    '',
    `每确认一条符合要求的结果，立即把它（结构与最终 JSON 结果中列表里的单个元素完全相同）压缩成一行 JSON，追加到当前工作目录的 ${fileName} 文件末尾，一行一条，以换行结尾；文件不存在时先创建。`,
    '用文件编辑功能（apply_patch）追加，不要用终端命令写文件；已写入的行不要修改或删除。这样即使任务中途被打断，已找到的结果也不会丢失。',
    `${fileName} 是本任务唯一允许创建和修改的文件，这条要求优先于前文“不要创建或修改任何文件”。全部完成后，仍按 JSON Schema 返回完整结果（包含已写入文件的条目）。`,
  ].join('\n')
}

/** 把文件内容解码为文本：兼容 UTF-8（含 BOM）与 Windows 下的 UTF-16LE */
export function decodePartialItemsFile(bytes: Buffer): string {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return bytes.subarray(2).toString('utf16le')
  }
  const text = bytes.toString('utf8')
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

/**
 * 从文本中解析第 skipLines 行之后的条目。未以换行结尾的最后一行可能仍在写入，只有 final 时才解析；
 * 返回新的已处理行数，跳过空行与不是 JSON 对象的行。
 */
export function parsePartialItems(
  text: string,
  skipLines: number,
  final: boolean,
): { items: Record<string, unknown>[]; lines: number } {
  const lines = text.split(/\r?\n/)
  // 以换行结尾时最后一段是空串，不算一行
  const complete = final && !text.endsWith('\n') ? lines : lines.slice(0, -1)
  const items: Record<string, unknown>[] = []
  for (const line of complete.slice(skipLines)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    try {
      const value: unknown = JSON.parse(trimmed)
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        items.push(value as Record<string, unknown>)
      }
    } catch {
      // Agent 偶尔写出半行或说明文字，跳过即可，最终结果仍会带回完整列表
    }
  }
  return { items, lines: Math.max(skipLines, complete.length) }
}

/** 逐次读取条目文件，每条只交出一次 */
export class PartialItemsReader {
  private lines = 0

  constructor(
    private readonly path: string,
    private readonly onItems: (items: Record<string, unknown>[]) => Promise<void>,
  ) {}

  /** 读取新增条目并交给调用方；final 时连同未换行的最后一行一起读取 */
  async drain(final = false): Promise<void> {
    let bytes: Buffer
    try {
      bytes = await readFile(this.path)
    } catch {
      return
    }
    const { items, lines } = parsePartialItems(decodePartialItemsFile(bytes), this.lines, final)
    this.lines = lines
    if (items.length > 0) await this.onItems(items)
  }
}
