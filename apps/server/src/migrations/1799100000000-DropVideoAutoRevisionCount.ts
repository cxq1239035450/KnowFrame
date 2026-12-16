/**
 * @file 删除脚本自动修订次数列
 * @description 脚本写好后不再自动初审，审核统一放在生成前，由 bot 校验驱动的脚本自动修订随之删除；删除 video_generations.auto_revision_count，并重建工作空间视图。回滚时恢复该列（默认 0）。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'
import { alterWithWorkspaceView } from '../common/workspace/workspace-view'

export class DropVideoAutoRevisionCount1799100000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', async () => {
      await runner.query(`ALTER TABLE public.video_generations DROP COLUMN "auto_revision_count"`)
    })
  }

  async down(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', async () => {
      await runner.query(
        `ALTER TABLE public.video_generations ADD "auto_revision_count" integer NOT NULL DEFAULT '0'`,
      )
      await runner.query(
        `COMMENT ON COLUMN public.video_generations.auto_revision_count IS '由 bot 校验自动触发的脚本修订次数'`,
      )
    })
  }
}
