/**
 * @file 视频创作模板迁移
 * @description 生成任务新增创作模板列。历史任务一律回填为外贸产品，保持原有的三视图门槛；新任务由服务端写入，不留列默认值。工作空间视图按建表时的列固定，加列时同步重建。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'
import { alterWithWorkspaceView } from '../common/workspace/workspace-view'

const TABLE = 'video_generations'

export class VideoContentTemplate1798300000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, TABLE, 'enterprise_profile_id', async () => {
      await runner.query(
        `ALTER TABLE public.${TABLE} ADD IF NOT EXISTS "content_template" character varying(32) NOT NULL DEFAULT 'trade_product'`,
      )
      await runner.query(
        `ALTER TABLE public.${TABLE} ALTER COLUMN "content_template" DROP DEFAULT`,
      )
      await runner.query(
        `COMMENT ON COLUMN public.${TABLE}.content_template IS '创作模板（trade_product 外贸产品 / free 自由创作），决定三视图门槛、脚本提示词与审核口径；历史任务为 trade_product'`,
      )
    })
  }
  async down(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, TABLE, 'enterprise_profile_id', () =>
      runner.query(`ALTER TABLE public.${TABLE} DROP COLUMN IF EXISTS "content_template"`),
    )
  }
}
