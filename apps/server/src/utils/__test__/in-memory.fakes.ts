/**
 * @file 内存仓储与队列测试替身
 * @description 供 Service 单元测试使用：内存仓储支持按字段相等与 In、IsNull、MoreThan、LessThan、LessThanOrEqual、ILike（%子串% 形式）、And 运算符过滤（条件数组按 OR 处理）、排序、分页、计数、条件更新（含 `"列" + n` 形式的自增表达式）、按条件删除、自增与带唯一键（可为组合键，含空值的组合不冲突）的忽略冲突插入，以及软删除（deletedAt 有值的行默认不参与查询，传 withDeleted 时包含）；队列替身记录投递的任务并可设置任务状态。不连接数据库与 Redis。
 */
import { randomUUID } from 'crypto'
import { FindOperator } from 'typeorm'

type Row = { id: string }
type Where = Record<string, unknown>
type Order = Record<string, 'ASC' | 'DESC'>
type UniqueKey = string | string[]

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

function matchesValue(expected: unknown, actual: unknown): boolean {
  if (!(expected instanceof FindOperator)) return actual === expected
  if (expected.type === 'in') return (expected.value as unknown as unknown[]).includes(actual)
  if (expected.type === 'isNull') return actual === null || actual === undefined
  if (expected.type === 'and')
    return (expected.value as unknown as unknown[]).every(child => matchesValue(child, actual))
  if (expected.type === 'ilike') {
    const substring = String(expected.value)
      .slice(1, -1)
      .replace(/\\([\\%_])/g, '$1')
    return typeof actual === 'string' && actual.toLowerCase().includes(substring.toLowerCase())
  }
  if (
    expected.type === 'lessThan' ||
    expected.type === 'lessThanOrEqual' ||
    expected.type === 'moreThan'
  ) {
    const limit = expected.value as unknown
    const [left, right] =
      actual instanceof Date && limit instanceof Date
        ? [actual.getTime(), limit.getTime()]
        : [actual, limit]
    if (typeof left !== 'number' || typeof right !== 'number') return false
    if (expected.type === 'moreThan') return left > right
    return expected.type === 'lessThanOrEqual' ? left <= right : left < right
  }
  throw new Error(`内存仓储不支持运算符：${expected.type}`)
}

/** 数组形式的条件按“任一满足”处理，与 TypeORM 的 where 数组（OR）一致 */
function matches(row: Row, where: Where | Where[] | undefined): boolean {
  if (!where) return true
  if (Array.isArray(where)) return where.some(item => matches(row, item))
  return Object.entries(where).every(([key, expected]) => matchesValue(expected, field(row, key)))
}

function sortRows<T extends Row>(rows: T[], order: Order | undefined): T[] {
  if (!order) return rows
  const comparable = (value: unknown): number | string =>
    value instanceof Date ? value.getTime() : typeof value === 'number' ? value : String(value)
  return [...rows].sort((a, b) => {
    for (const [key, direction] of Object.entries(order)) {
      const left = comparable(field(a, key))
      const right = comparable(field(b, key))
      if (left === right) continue
      const result = left < right ? -1 : 1
      return direction === 'DESC' ? -result : result
    }
    return 0
  })
}

interface FindOptions {
  where?: Where | Where[]
  order?: Order
  skip?: number
  take?: number
  withDeleted?: boolean
}

/** 与 TypeORM 的 DeleteDateColumn 一致：软删除的行默认不可见 */
const visible = (row: Row, withDeleted = false): boolean =>
  withDeleted || field(row, 'deletedAt') === undefined || field(row, 'deletedAt') === null

export class InMemoryRepository<T extends Row> {
  readonly rows = new Map<string, T>()
  private clock = Date.parse('2026-01-01T00:00:00.000Z')

  constructor(
    private readonly defaults: Partial<T> = {},
    /** 唯一键：忽略冲突的插入（orIgnore）按这些字段（或组合字段）判断重复 */
    private readonly uniqueKeys: UniqueKey[] = [],
  ) {}

  /** 单调递增的时间戳，保证按时间排序的结果稳定 */
  now(): Date {
    this.clock += 1000
    return new Date(this.clock)
  }

  all(): T[] {
    return [...this.rows.values()]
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

  async insert(input: Partial<T>): Promise<{ identifiers: Array<{ id: string }> }> {
    const row = this.seed(input)
    return { identifiers: [{ id: row.id }] }
  }

  async save(input: Partial<T>): Promise<T> {
    return this.seed(input)
  }

  async findOne(options: { where: Where; withDeleted?: boolean }): Promise<T | null> {
    return (
      this.all().find(row => visible(row, options.withDeleted) && matches(row, options.where)) ??
      null
    )
  }

  async find(options: FindOptions = {}): Promise<T[]> {
    return (await this.findAndCount(options))[0]
  }

  async findAndCount(options: FindOptions = {}): Promise<[T[], number]> {
    const rows = sortRows(
      this.all().filter(row => visible(row, options.withDeleted) && matches(row, options.where)),
      options.order,
    )
    const skip = options.skip ?? 0
    return [rows.slice(skip, skip + (options.take ?? rows.length)), rows.length]
  }

  async count(options: { where?: Where; withDeleted?: boolean } = {}): Promise<number> {
    return this.all().filter(row => visible(row, options.withDeleted) && matches(row, options.where))
      .length
  }

  async exists(options: { where: Where }): Promise<boolean> {
    return (await this.count(options)) > 0
  }

  async update(where: Where, patch: Partial<T>): Promise<{ affected: number }> {
    let affected = 0
    for (const row of this.rows.values()) {
      if (!matches(row, where)) continue
      Object.assign(row, resolvePatch(row, patch as Record<string, unknown>), {
        updatedAt: this.now(),
      })
      affected += 1
    }
    return { affected }
  }

  async delete(where: Where): Promise<{ affected: number }> {
    let affected = 0
    for (const row of this.all()) {
      if (!matches(row, where)) continue
      this.rows.delete(row.id)
      affected += 1
    }
    return { affected }
  }

  async softDelete(where: Where): Promise<{ affected: number }> {
    let affected = 0
    for (const row of this.rows.values()) {
      if (!visible(row) || !matches(row, where)) continue
      Object.assign(row, { deletedAt: this.now() })
      affected += 1
    }
    return { affected }
  }

  async increment(where: Where, key: string, by: number): Promise<{ affected: number }> {
    let affected = 0
    for (const row of this.rows.values()) {
      if (!matches(row, where)) continue
      const current = field(row, key)
      Object.assign(row, { [key]: (typeof current === 'number' ? current : 0) + by })
      affected += 1
    }
    return { affected }
  }

  /** 只支持 insert().into().values().orIgnore().returning().execute() 链 */
  createQueryBuilder(): InsertBuilder<T> {
    return new InsertBuilder(this, this.uniqueKeys)
  }
}

/** 与 PostgreSQL 一致：组合键中任一字段为空时不视为重复 */
function conflicts(row: Row, value: Record<string, unknown>, key: UniqueKey): boolean {
  const keys = typeof key === 'string' ? [key] : key
  return keys.every(name => {
    const expected = value[name]
    return expected !== null && expected !== undefined && field(row, name) === expected
  })
}

class InsertBuilder<T extends Row> {
  private pending: Array<Partial<T>> = []
  private ignoreConflicts = false

  constructor(
    private readonly repository: InMemoryRepository<T>,
    private readonly uniqueKeys: UniqueKey[],
  ) {}

  insert(): this {
    return this
  }

  into(): this {
    return this
  }

  values(values: Partial<T> | Array<Partial<T>>): this {
    this.pending = Array.isArray(values) ? values : [values]
    return this
  }

  orIgnore(): this {
    this.ignoreConflicts = true
    return this
  }

  returning(): this {
    return this
  }

  async execute(): Promise<{ raw: Array<{ id: string }> }> {
    const raw: Array<{ id: string }> = []
    for (const value of this.pending) {
      const conflict = this.repository
        .all()
        .some(row =>
          this.uniqueKeys.some(key => conflicts(row, value as Record<string, unknown>, key)),
        )
      if (conflict) {
        if (this.ignoreConflicts) continue
        throw new Error('唯一约束冲突')
      }
      raw.push({ id: this.repository.seed(value).id })
    }
    return { raw }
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
    if (!this.states.has(opts.jobId)) this.jobs.push({ name, data, opts })
    this.states.set(opts.jobId, 'waiting')
    return { id: opts.jobId }
  })

  getJobState = jest.fn(async (jobId: string) => this.states.get(jobId) ?? 'unknown')
}

/** 只读取配置值的 ConfigService 替身 */
export function fakeConfig(values: Record<string, unknown>): { get: (key: string) => unknown } {
  return { get: (key: string) => values[key] }
}
