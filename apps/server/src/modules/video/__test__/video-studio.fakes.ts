/**
 * @file 视频工作室测试替身
 * @description 供视频工作室与视频分析单元测试使用的内存仓储、队列与配置替身：支持 OR、大小写不敏感的字面子串、按字段相等、typeorm 范围运算符、IsNull、Not 与 In 过滤、排序、分页、计数、条件更新（含 `"列" + n` 形式的自增表达式）与条件删除，不连接数据库与 Redis。更新时可模拟 PostgreSQL 返回写入的草稿版本。
 */
import { randomUUID } from 'crypto'
import { FindOperator } from 'typeorm'
import { InMemoryRepository as UniqueRepository } from '@utils/__test__/in-memory.fakes'
import type { VideoDraftRevisionEntity } from '../entities/video-draft-revision.entity'
import { VideoDraftHistoryService } from '../studio/video-draft-history.service'

type Row = { id: string }
type Where = Record<string, unknown>
type Order = Record<string, 'ASC' | 'DESC'>

function matchesOperator(operator: FindOperator<unknown>, actual: unknown): boolean {
  const value = operator.value
  const compare = (a: unknown, b: unknown): number =>
    a instanceof Date && b instanceof Date ? a.getTime() - b.getTime() : Number(a) - Number(b)
  switch (operator.type) {
    case 'moreThanOrEqual':
      return compare(actual, value) >= 0
    case 'lessThanOrEqual':
      return compare(actual, value) <= 0
    case 'isNull':
      return actual === null || actual === undefined
    case 'not': {
      if (operator.child) return !matchesOperator(operator.child, actual)
      return actual !== null && actual !== undefined && actual !== value
    }
    case 'ilike': {
      const substring = String(value)
        .slice(1, -1)
        .replace(/\\([\\%_])/g, '$1')
      return typeof actual === 'string' && actual.toLowerCase().includes(substring.toLowerCase())
    }
    case 'in':
      return (value as unknown as unknown[]).includes(actual)
    case 'between': {
      const [from, to] = value as unknown as [unknown, unknown]
      return compare(actual, from) >= 0 && compare(actual, to) <= 0
    }
    default:
      throw new Error(`内存仓储不支持运算符：${operator.type}`)
  }
}

const field = (row: Row, key: string): unknown => (row as Record<string, unknown>)[key]

const INCREMENT = /^"(\w+)" \+ (\d+)$/

/** 把 TypeORM 原生 SQL 表达式（仅支持 `"列" + n` 自增）换算为写入值 */
function resolvePatch(row: Row, patch: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(patch).map(([key, value]) => {
      if (typeof value !== 'function') return [key, value]
      const expression = String((value as () => unknown)())
      const match = INCREMENT.exec(expression)
      if (!match) throw new Error(`内存仓储不支持表达式：${expression}`)
      return [key, Number(field(row, key) ?? 0) + Number(match[2])]
    }),
  )
}

function matches(row: Row, where: Where | Where[] | undefined): boolean {
  if (!where) return true
  if (Array.isArray(where)) return where.some(part => matches(row, part))
  return Object.entries(where).every(([key, expected]) =>
    expected instanceof FindOperator
      ? matchesOperator(expected, field(row, key))
      : field(row, key) === expected,
  )
}

function sortRows<T extends Row>(rows: T[], order: Order | undefined): T[] {
  if (!order) return rows
  const toComparable = (value: unknown): number | string =>
    value instanceof Date ? value.getTime() : typeof value === 'number' ? value : String(value)
  return [...rows].sort((a, b) => {
    for (const [key, direction] of Object.entries(order)) {
      const left = toComparable(field(a, key))
      const right = toComparable(field(b, key))
      if (left === right) continue
      const result = left < right ? -1 : 1
      return direction === 'DESC' ? -result : result
    }
    return 0
  })
}

export class InMemoryRepository<T extends Row> {
  readonly rows = new Map<string, T>()
  private clock = Date.parse('2026-01-01T00:00:00.000Z')

  constructor(private readonly defaults: Partial<T> = {}) {}

  /** 单调递增的时间戳，保证按时间排序的结果稳定 */
  now(): Date {
    this.clock += 1000
    return new Date(this.clock)
  }

  create(input: Partial<T>): T {
    return { ...input } as T
  }

  seed(input: Partial<T>): T {
    const now = this.now()
    const row = {
      ...this.defaults,
      createdAt: now,
      updatedAt: now,
      ...input,
      id: input.id ?? randomUUID(),
    } as unknown as T
    this.rows.set(row.id, row)
    return row
  }

  async insert(input: Partial<T>): Promise<void> {
    this.seed(input)
  }

  async save(input: Partial<T>): Promise<T> {
    return this.seed(input)
  }

  async findOne(options: { where: Where }): Promise<T | null> {
    return [...this.rows.values()].find(row => matches(row, options.where)) ?? null
  }

  async find(options: { where?: Where; order?: Order; take?: number } = {}): Promise<T[]> {
    const rows = sortRows(
      [...this.rows.values()].filter(row => matches(row, options.where)),
      options.order,
    )
    return rows.slice(0, options.take ?? rows.length)
  }

  async findAndCount(
    options: { where?: Where | Where[]; order?: Order; skip?: number; take?: number } = {},
  ): Promise<[T[], number]> {
    const rows = sortRows(
      [...this.rows.values()].filter(row => matches(row, options.where)),
      options.order,
    )
    const skip = options.skip ?? 0
    return [rows.slice(skip, skip + (options.take ?? rows.length)), rows.length]
  }

  async count(options: { where?: Where } = {}): Promise<number> {
    return [...this.rows.values()].filter(row => matches(row, options.where)).length
  }

  async delete(where: Where): Promise<{ affected: number }> {
    let affected = 0
    for (const row of [...this.rows.values()]) {
      if (!matches(row, where)) continue
      this.rows.delete(row.id)
      affected += 1
    }
    return { affected }
  }

  async update(
    where: Where,
    patch: Partial<T>,
    options?: { returning?: string[] },
  ): Promise<{ affected: number; raw?: unknown[] }> {
    let affected = 0
    const raw: unknown[] = []
    for (const row of this.rows.values()) {
      if (!matches(row, where)) continue
      Object.assign(row, resolvePatch(row, patch as Record<string, unknown>), {
        updatedAt: this.now(),
      })
      if (options?.returning?.includes('draftRevision')) {
        raw.push({ draft_revision: field(row, 'draftRevision') })
      }
      affected += 1
    }
    return options?.returning ? { affected, raw } : { affected }
  }
}

export interface QueuedJob {
  name: string
  data: unknown
  opts: { jobId: string; attempts?: number }
}

export class FakeQueue {
  readonly jobs: QueuedJob[] = []
  readonly states = new Map<string, string>()

  add = jest.fn(async (name: string, data: unknown, opts: QueuedJob['opts']) => {
    this.jobs.push({ name, data, opts })
    this.states.set(opts.jobId, 'waiting')
    return { id: opts.jobId }
  })

  getJobState = jest.fn(async (jobId: string) => this.states.get(jobId) ?? 'unknown')
}

/** 按键返回固定值的 ConfigService 替身；未列出的键返回 fallback */
export function fakeConfig(values: Record<string, unknown>, fallback: unknown = 1234): never {
  return { get: (key: string) => (key in values ? values[key] : fallback) } as never
}

/** 基于内存仓储的草稿历史版本服务；revisions 与数据库一样按任务与版本号唯一 */
export function createDraftHistory(
  generations: unknown,
  revisions = new UniqueRepository<VideoDraftRevisionEntity>({}, [['generationId', 'revision']]),
): VideoDraftHistoryService {
  return new VideoDraftHistoryService(generations as never, revisions as never)
}

/** 1×1 透明 PNG */
export const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
)

/** 只有文件头的 MP4（ftyp isom） */
export const MP4_BYTES = Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18]),
  Buffer.from('ftypisom', 'ascii'),
  Buffer.alloc(12),
])
