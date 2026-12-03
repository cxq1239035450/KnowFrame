/**
 * @file 分页工具
 * @description 在分页参数与 TypeORM skip/take 之间转换，并组装统一分页结果。
 */
import type { PageResult, PaginationQuery } from '@knowframe/shared'

export function toSkipTake(query: PaginationQuery): { skip: number; take: number } {
  return { skip: (query.page - 1) * query.pageSize, take: query.pageSize }
}

export function toPageResult<T>(items: T[], total: number, query: PaginationQuery): PageResult<T> {
  return { items, total, page: query.page, pageSize: query.pageSize }
}
