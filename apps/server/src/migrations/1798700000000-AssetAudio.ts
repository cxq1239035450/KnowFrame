/**
 * @file 素材库背景音乐迁移
 * @description 素材表 assets 增加音频时长与授权说明两列（图片为空），并更新取用次数相关列的注释（也统计用作配乐）；加列时同步重建 assets 的工作空间视图。宽高列本来就可为空，音频不填。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'
import { alterWithWorkspaceView } from '../common/workspace/workspace-view'

export class AssetAudio1798700000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'assets', 'workspace_id', async () => {
      await runner.query('ALTER TABLE public.assets ADD IF NOT EXISTS "duration_sec" real')
      await runner.query('ALTER TABLE public.assets ADD IF NOT EXISTS "license_note" text')
      await runner.query(
        `COMMENT ON COLUMN public.assets.duration_sec IS '音频时长（秒），图片或无法识别时为空'`,
      )
      await runner.query(
        `COMMENT ON COLUMN public.assets.license_note IS '音频的授权说明或来源，图片为空'`,
      )
      await runner.query(
        `COMMENT ON COLUMN public.assets.usage_count IS '被添加为参考图或用作配乐的次数'`,
      )
      await runner.query(
        `COMMENT ON COLUMN public.assets.last_used_at IS '最近一次被添加为参考图或用作配乐的时间'`,
      )
    })
  }

  async down(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'assets', 'workspace_id', async () => {
      await runner.query('ALTER TABLE public.assets DROP COLUMN IF EXISTS "license_note"')
      await runner.query('ALTER TABLE public.assets DROP COLUMN IF EXISTS "duration_sec"')
      await runner.query(`COMMENT ON COLUMN public.assets.usage_count IS '被添加为参考图的次数'`)
      await runner.query(
        `COMMENT ON COLUMN public.assets.last_used_at IS '最近一次被添加为参考图的时间'`,
      )
    })
  }
}
