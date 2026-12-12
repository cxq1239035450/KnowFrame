/**
 * @file 企业工作空间连接复用测试
 * @description 使用同一内存连接模拟 PostgreSQL 连接池，在真实的 TypeORM QueryRunner 上验证绑定时序、重用与失败保护。
 */
import { EventEmitter } from 'node:events'
import { runCreatingWorkspace, runInWorkspace } from '../workspace-context'
import { WorkspaceDataSource } from '../workspace-data-source'

const A = '4ad421a7-3d3d-4267-a02b-cd47e633a3be'
const B = '6eb8e59c-fbd7-4ceb-b770-2102c907d754'

function pool() {
  const source = new WorkspaceDataSource({ type: 'postgres' })
  const release = jest.fn()
  const query = jest.fn(async (_sql: string, _values?: string[]) => ({ rows: [], rowCount: 0 }))
  const client = Object.assign(new EventEmitter(), { query })
  jest.spyOn(source.driver, 'obtainMasterConnection').mockResolvedValue([client, release])
  return { source, query, release }
}

describe('工作空间数据源', () => {
  it('事务并发连接只绑定一次，同一连接借给下一个企业、创建操作和无上下文调用时重新绑定', async () => {
    const { source, query, release } = pool()
    const runner = runInWorkspace(A, () => source.createQueryRunner())
    await Promise.all([runner.connect(), runner.connect()])
    await runInWorkspace(B, () => runner.query('SELECT 1'))
    await runner.release()
    await runInWorkspace(B, () => source.query('SELECT 2'))
    await runCreatingWorkspace(() => source.query('SELECT 3'))
    await source.query('SELECT 4')
    const bind = expect.stringContaining("set_config('knowframe.workspace_id'")
    expect(query.mock.calls).toEqual([
      [bind, [A, 'off']],
      ['SELECT 1', undefined],
      [bind, [B, 'off']],
      ['SELECT 2', undefined],
      [bind, ['', 'on']],
      ['SELECT 3', undefined],
      [bind, ['', 'off']],
      ['SELECT 4', undefined],
    ])
    expect(query.mock.calls[0]?.[0]).toContain('kf_workspace,public')
    expect(release).toHaveBeenCalledTimes(4)
  })

  it('设置企业失败时不执行任何业务 SQL，仍将连接释放给池', async () => {
    const { source, query, release } = pool()
    query.mockRejectedValueOnce(new Error('binding failed'))
    await expect(runInWorkspace(A, () => source.query('SELECT 1'))).rejects.toThrow(
      'binding failed',
    )
    expect(query).toHaveBeenCalledTimes(1)
    expect(release).toHaveBeenCalledTimes(1)
  })
})
