/**
 * @file 脚本设置快照迁移
 * @description 生成任务增加 script_settings（jsonb，可为空）：记录最近一次写脚本时采用的原生声音、字幕、生成方式、引导方式、模型与是否已有首帧图，之后改动这些设置时页面据此提示重写脚本；旧任务保持为空。加列的表同步重建工作空间视图，回滚时删除该列。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'
import { alterWithWorkspaceView } from '../common/workspace/workspace-view'

export class VideoScriptSettings1799400000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', async () => {
      await runner.query(`ALTER TABLE public.video_generations ADD "script_settings" jsonb`)
      await runner.query(
        `COMMENT ON COLUMN public.video_generations.script_settings IS '最近一次写脚本时采用的镜头生成设置（原生声音、字幕、生成方式、引导方式、模型、是否已有首帧图）；之后改动这些设置时页面据此提示重写脚本，为空表示旧任务或尚未写脚本'`,
      )
    })
  }

  async down(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', () =>
      runner.query('ALTER TABLE public.video_generations DROP COLUMN IF EXISTS "script_settings"'),
    )
  }
}
