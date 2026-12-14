/**
 * @file 工作空间视图维护
 * @description 业务连接通过 kf_workspace 下的视图读写，视图的列在创建时固定，业务表加减列后必须重建。迁移用这里的函数重建视图，启动检查用这里的纯函数找出视图缺失的列。
 */
import type { QueryRunner } from 'typeorm'

const SCOPE = "NULLIF(current_setting('knowframe.workspace_id', true), '')::uuid"

/** 与创建工作空间时一致：只暴露当前企业的行，写入也必须属于当前企业 */
export function workspaceViewSql(table: string, owner: string, extraFields = ''): string {
  const fields = extraFields ? `t.*, ${extraFields}` : 't.*'
  return `CREATE VIEW kf_workspace.${table} AS
    SELECT ${fields} FROM public.${table} t WHERE t.${owner} = ${SCOPE}
    WITH CASCADED CHECK OPTION`
}

/**
 * 先删视图再执行表结构变更，最后按新列重建。CREATE OR REPLACE 不能删列，统一走删除重建。
 * 视图上没有触发器和权限，企业校验触发器挂在 public 表上，删除重建不影响它们。
 */
export async function alterWithWorkspaceView(
  runner: QueryRunner,
  table: string,
  owner: string,
  alter: () => Promise<void>,
): Promise<void> {
  await runner.query(`DROP VIEW IF EXISTS kf_workspace.${table}`)
  await alter()
  await runner.query(workspaceViewSql(table, owner))
}

export interface WorkspaceTable {
  tableName: string
  columns: readonly { databaseName: string }[]
}

/** 返回实体声明了、但工作空间视图里没有的列（`表.列`）；视图整个缺失时返回 `表` */
export function findMissingWorkspaceColumns(
  tables: readonly WorkspaceTable[],
  viewColumns: readonly { table_name: string; column_name: string }[],
): string[] {
  const present = new Map<string, Set<string>>()
  for (const row of viewColumns) {
    const columns = present.get(row.table_name) ?? new Set<string>()
    columns.add(row.column_name)
    present.set(row.table_name, columns)
  }
  const missing: string[] = []
  for (const table of tables) {
    const columns = present.get(table.tableName)
    if (!columns) {
      missing.push(table.tableName)
      continue
    }
    for (const column of table.columns) {
      if (!columns.has(column.databaseName))
        missing.push(`${table.tableName}.${column.databaseName}`)
    }
  }
  return missing
}
