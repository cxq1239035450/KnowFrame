/**
 * @file 工作空间运行时数据源
 * @description API 和 worker 的每个 QueryRunner 在取得连接后、执行第一条 SQL 前绑定所属企业。同一事务沿用同一归属，CLI 迁移仍直接管理 public 的表。启动时核对每个实体的工作空间视图存在且列齐全。
 */
import { DataSource, type DataSourceOptions, type QueryRunner } from 'typeorm'
import { currentWorkspaceId, isCreatingWorkspace } from './workspace-context'
import { findMissingWorkspaceColumns } from './workspace-view'

interface PgConnection {
  query: (sql: string, args: string[]) => Promise<unknown>
}

const BIND = `SELECT set_config('knowframe.workspace_id', $1, false),
  set_config('knowframe.creating_workspace', $2, false),
  set_config('search_path','kf_workspace,public',false)`

export class WorkspaceDataSource extends DataSource {
  constructor(options: DataSourceOptions) {
    if (options.type !== 'postgres') throw new Error('企业工作空间仅支持 PostgreSQL')
    super({ ...options, schema: 'kf_workspace' })
  }

  override async initialize(): Promise<this> {
    await super.initialize()
    try {
      // 原生 SQL 也使用工作空间视图。新表未建视图时会回落到 public，加列后未重建视图会在请求时才报错，两种情况都禁止启动。
      const columns: { table_name: string; column_name: string }[] = await this.query(
        `SELECT c.table_name, c.column_name FROM information_schema.columns c
         JOIN pg_views v ON v.schemaname = c.table_schema AND v.viewname = c.table_name
         WHERE c.table_schema = 'kf_workspace' AND c.table_name = ANY($1::text[])`,
        [this.entityMetadatas.map(m => m.tableName)],
      )
      const missing = findMissingWorkspaceColumns(this.entityMetadatas, columns)
      if (missing.length)
        throw new Error(
          `企业工作空间视图不完整（${missing.slice(0, 10).join('、')}），请先运行 pnpm db:migrate`,
        )
      return this
    } catch (error) {
      await this.destroy()
      throw error
    }
  }

  override createQueryRunner(mode: 'master' | 'slave' = 'master'): QueryRunner {
    const runner = super.createQueryRunner(mode)
    const acquire = runner.connect.bind(runner)
    const args = [currentWorkspaceId() ?? '', isCreatingWorkspace() ? 'on' : 'off']
    // 必须对无上下文的请求也覆盖连接池中的旧值。并行查询同一事务只绑定一次。
    let bound: Promise<PgConnection> | undefined
    runner.connect = () => {
      bound ??= acquire().then(async (client: PgConnection) => {
        await client.query(BIND, args)
        return client
      })
      return bound
    }
    return runner
  }
}
