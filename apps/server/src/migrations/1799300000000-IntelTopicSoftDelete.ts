/**
 * @file 行业采集配置软删除迁移
 * @description intel_topics 增加删除时间 deleted_at（为空表示未删除），名称唯一索引改为只约束未删除的配置，删除后可以同名重建；加列时同步重建工作空间视图。回滚时若已有同名的删除记录会因唯一索引失败，需要先清理。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'
import { alterWithWorkspaceView } from '../common/workspace/workspace-view'

const OLD_INDEX = 'IDX_ca8b4dcfd32f5b052048c3363b'
const NEW_INDEX = 'IDX_4d1cb7c9e5b7f9f7b9725e81c9'

export class IntelTopicSoftDelete1799300000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'intel_topics', 'workspace_id', async () => {
      await runner.query(
        `ALTER TABLE public.intel_topics ADD IF NOT EXISTS "deleted_at" TIMESTAMP WITH TIME ZONE`,
      )
      await runner.query(
        `COMMENT ON COLUMN public.intel_topics.deleted_at IS '删除时间；为空表示未删除，删除后不再出现在列表与定时采集中'`,
      )
    })
    await runner.query(`DROP INDEX IF EXISTS public."${OLD_INDEX}"`)
    await runner.query(
      `CREATE UNIQUE INDEX "${NEW_INDEX}" ON public.intel_topics ("workspace_id", "name_key") WHERE "deleted_at" IS NULL`,
    )
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP INDEX IF EXISTS public."${NEW_INDEX}"`)
    await runner.query(
      `CREATE UNIQUE INDEX "${OLD_INDEX}" ON public.intel_topics ("workspace_id", "name_key")`,
    )
    await alterWithWorkspaceView(runner, 'intel_topics', 'workspace_id', async () => {
      await runner.query(`ALTER TABLE public.intel_topics DROP COLUMN IF EXISTS "deleted_at"`)
    })
  }
}
