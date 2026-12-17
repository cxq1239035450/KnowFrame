/**
 * @file Agent 边做边交条目文件测试
 * @description 验证按行增量解析（未换行的最后一行只在最终读取时解析，跳过空行与非 JSON 行）、UTF-8 BOM 与 UTF-16LE 解码，以及读取器每条只交出一次、文件不存在时不报错。
 */
import { mkdtemp, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import {
  decodePartialItemsFile,
  parsePartialItems,
  PartialItemsReader,
  partialItemsInstruction,
} from '../agent/adapters/partial-items-file'

describe('parsePartialItems', () => {
  it('只解析完整的新行，未换行的最后一行留到最终读取', () => {
    const text = '{"a":1}\n\nnot json\n[1]\n{"b":2}'
    expect(parsePartialItems(text, 0, false)).toEqual({ items: [{ a: 1 }], lines: 4 })
    expect(parsePartialItems(text, 4, false)).toEqual({ items: [], lines: 4 })
    expect(parsePartialItems(text, 4, true)).toEqual({ items: [{ b: 2 }], lines: 5 })
    expect(parsePartialItems(`${text}\n{"c":3}\n`, 4, false)).toEqual({
      items: [{ b: 2 }, { c: 3 }],
      lines: 6,
    })
  })
})

describe('decodePartialItemsFile', () => {
  it('兼容 UTF-8 BOM 与 UTF-16LE', () => {
    expect(decodePartialItemsFile(Buffer.from('\ufeff{"标题":"阀门"}', 'utf8'))).toBe(
      '{"标题":"阀门"}',
    )
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('{"a":"中"}', 'utf16le')])
    expect(decodePartialItemsFile(utf16)).toBe('{"a":"中"}')
  })
})

describe('PartialItemsReader', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'kf-partial-'))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('每条只交出一次，文件不存在时不报错', async () => {
    const path = join(dir, 'partial-items.jsonl')
    const delivered: Record<string, unknown>[][] = []
    const reader = new PartialItemsReader(path, async items => {
      delivered.push(items)
    })
    await reader.drain()
    await writeFile(path, '{"a":1}\n')
    await reader.drain()
    await writeFile(path, '{"a":1}\n{"b":2}\n')
    await reader.drain()
    await reader.drain(true)
    expect(delivered).toEqual([[{ a: 1 }], [{ b: 2 }]])
  })

  it('提示词说明写明文件名，并优先于不要修改文件的要求', () => {
    const text = partialItemsInstruction()
    expect(text).toContain('partial-items.jsonl')
    expect(text).toContain('优先于前文')
  })
})
