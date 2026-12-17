/**
 * @file 对话创建脚本迁移
 * @description 生成任务增加 creative_brief（text，可为空）：对话创建时确认的创意方向与补充要求，写进脚本提示词，重写脚本时保留；助手会话增加 brief（jsonb，可为空）：新建脚本会话（video_brief）的脚本要点，刷新页面后恢复。加列的表同步重建工作空间视图，回滚时删除这两列。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'
import { alterWithWorkspaceView } from '../common/workspace/workspace-view'

export class VideoBriefChat1799500000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', async () => {
      await runner.query(`ALTER TABLE public.video_generations ADD "creative_brief" text`)
      await runner.query(
        `COMMENT ON COLUMN public.video_generations.creative_brief IS '对话创建时确认的创意方向与补充要求，写进脚本提示词，重写脚本时保留；表单创建或旧任务为空'`,
      )
    })
    await alterWithWorkspaceView(runner, 'assistant_conversations', 'workspace_id', async () => {
      await runner.query(`ALTER TABLE public.assistant_conversations ADD "brief" jsonb`)
      await runner.query(
        `COMMENT ON COLUMN public.assistant_conversations.brief IS '新建脚本会话的脚本要点（字段值、来源、创意方向与是否已附图片）；其他作用范围为空，转为任务会话后保留原值'`,
      )
    })
  }

  async down(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'assistant_conversations', 'workspace_id', () =>
      runner.query('ALTER TABLE public.assistant_conversations DROP COLUMN IF EXISTS "brief"'),
    )
    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', () =>
      runner.query('ALTER TABLE public.video_generations DROP COLUMN IF EXISTS "creative_brief"'),
    )
  }
}
