/**
 * @file 首页测试替身
 * @description 供首页助手单元测试使用的内存仓储、队列与配置替身：支持按字段相等与 LessThan 过滤（Raw 预筛选视为全部匹配）、多字段排序、分页、条件更新与删除，不连接数据库与 Redis。
 */
import { randomUUID } from 'crypto'
import { FindOperator } from 'typeorm'

type Row = { id: string }
type Where = Record<string, unknown>
type Order = Record<string, 'ASC' | 'DESC'>

const toComparable = (value: unknown): number | string =>
  value instanceof Date ? value.getTime() : typeof value === 'number' ? value : String(value)

const field = (row: Row, key: string): unknown => (row as Record<string, unknown>)[key]

function matches(row: Row, where: Where | undefined): boolean {
  if (!where) return true
  return Object.entries(where).every(([key, expected]) => {
    if (!(expected instanceof FindOperator)) return field(row, key) === expected
    // Raw 只用于数据库侧预筛选，业务代码会再逐条核对，替身视为全部匹配
    if (expected.type === 'raw') return true
    if (expected.type !== 'lessThan') throw new Error(`内存仓储不支持运算符：${expected.type}`)
    return toComparable(field(row, key)) < toComparable(expected.value)
  })
}

function sortRows<T extends Row>(rows: T[], order: Order | undefined): T[] {
  if (!order) return rows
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
    options: { where?: Where; order?: Order; skip?: number; take?: number } = {},
  ): Promise<[T[], number]> {
    const rows = sortRows(
      [...this.rows.values()].filter(row => matches(row, options.where)),
      options.order,
    )
    const skip = options.skip ?? 0
    return [rows.slice(skip, skip + (options.take ?? rows.length)), rows.length]
  }

  async update(where: Where, patch: Partial<T>): Promise<{ affected: number }> {
    let affected = 0
    for (const row of this.rows.values()) {
      if (!matches(row, where)) continue
      Object.assign(row, patch, { updatedAt: this.now() })
      affected += 1
    }
    return { affected }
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

export function fakeConfig(values: Record<string, unknown>): never {
  return { get: (key: string) => values[key] } as never
}
