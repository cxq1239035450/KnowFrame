/**
 * @file 工作空间运行时数据源
 * @description API 和 worker 的每个 QueryRunner 在取得连接后、执行第一条 SQL 前绑定所属企业。同一事务沿用同一归属，CLI 迁移仍直接管理 public 的表。
 */
import { DataSource, type DataSourceOptions, type QueryRunner } from 'typeorm'
import { currentWorkspaceId, isCreatingWorkspace } from './workspace-context'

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
      // 原生 SQL 也使用工作空间视图。新表未创建视图时禁止继续启动，避免回落到 public。
      const missing: { name: string }[] = await this.query(
        `SELECT name FROM unnest($1::text[]) AS name
         WHERE NOT EXISTS (SELECT 1 FROM pg_views WHERE schemaname='kf_workspace' AND viewname=name)`,
        [this.entityMetadatas.map(m => m.tableName)],
      )
      if (missing.length) throw new Error('企业工作空间视图不完整，请先运行 pnpm db:migrate')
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
