/**
 * @file 工作空间视图维护测试
 * @description 验证视图 SQL 保持企业过滤与写入检查，加列时先删视图再按新列重建，启动检查能发现缺失的视图和列。
 */
import type { QueryRunner } from 'typeorm'
import {
  alterWithWorkspaceView,
  findMissingWorkspaceColumns,
  workspaceViewSql,
} from '../workspace-view'

describe('工作空间视图维护', () => {
  it('视图只暴露当前企业的行并检查写入，可附加系统列', () => {
    const sql = workspaceViewSql('video_ratings', 'workspace_id', 't.xmax')
    expect(sql).toContain('CREATE VIEW kf_workspace.video_ratings')
    expect(sql).toContain('SELECT t.*, t.xmax FROM public.video_ratings t')
    expect(sql).toContain(
      "t.workspace_id = NULLIF(current_setting('knowframe.workspace_id', true), '')::uuid",
    )
    expect(sql).toContain('WITH CASCADED CHECK OPTION')
  })

  it('先删视图、再改表、最后重建视图', async () => {
    const calls: string[] = []
    const runner = { query: jest.fn(async (sql: string) => void calls.push(sql)) }
    await alterWithWorkspaceView(
      runner as unknown as QueryRunner,
      'video_clips',
      'workspace_id',
      async () => {
        calls.push('alter')
      },
    )
    expect(calls[0]).toBe('DROP VIEW IF EXISTS kf_workspace.video_clips')
    expect(calls[1]).toBe('alter')
    expect(calls[2]).toContain('CREATE VIEW kf_workspace.video_clips')
    expect(calls).toHaveLength(3)
  })

  it('找出缺失的视图和视图中缺失的列，多出的系统列不算错误', () => {
    const tables = [
      {
        tableName: 'video_reference_images',
        columns: [{ databaseName: 'id' }, { databaseName: 'name' }],
      },
      { tableName: 'video_ratings', columns: [{ databaseName: 'id' }] },
      { tableName: 'video_clips', columns: [{ databaseName: 'id' }] },
    ]
    const view = [
      { table_name: 'video_reference_images', column_name: 'id' },
      { table_name: 'video_ratings', column_name: 'id' },
      { table_name: 'video_ratings', column_name: 'xmax' },
    ]
    expect(findMissingWorkspaceColumns(tables, view)).toEqual([
      'video_reference_images.name',
      'video_clips',
    ])
    expect(findMissingWorkspaceColumns(tables.slice(1, 2), view)).toEqual([])
  })
})
