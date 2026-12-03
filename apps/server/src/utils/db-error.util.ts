/**
 * @file 数据库错误工具
 * @description 识别 PostgreSQL 唯一约束冲突，用于幂等写入时把重复插入视为成功。
 */
import { QueryFailedError } from 'typeorm'

const PG_UNIQUE_VIOLATION = '23505'

export function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false
  const driverError: unknown = error.driverError
  return (
    typeof driverError === 'object' &&
    driverError !== null &&
    'code' in driverError &&
    driverError.code === PG_UNIQUE_VIOLATION
  )
}
