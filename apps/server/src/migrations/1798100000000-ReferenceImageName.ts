/**
 * @file 参考图名称迁移
 * @description 视频参考图新增可空的名称列，旧图片保持未命名，页面仍按序号显示。工作空间视图按建表时的列固定，加列时同步重建。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'
import { alterWithWorkspaceView } from '../common/workspace/workspace-view'

const TABLE = 'video_reference_images'

export class ReferenceImageName1798100000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, TABLE, 'workspace_id', async () => {
      await runner.query(
        `ALTER TABLE public.${TABLE} ADD IF NOT EXISTS "name" character varying(40)`,
      )
      await runner.query(
        `COMMENT ON COLUMN public.${TABLE}.name IS '用户起的名称，只用于展示和关联分镜资源时的默认名称；未命名为空'`,
      )
    })
  }
  async down(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, TABLE, 'workspace_id', () =>
      runner.query(`ALTER TABLE public.${TABLE} DROP COLUMN IF EXISTS "name"`),
    )
  }
}
