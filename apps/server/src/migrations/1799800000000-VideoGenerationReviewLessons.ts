/**
 * @file 生成任务审核经验迁移
 * @description 生成任务增加 review_lessons（最近一次写脚本时采用的已审批审核经验，生成前审核按同一批核对），并重建其工作空间视图。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'
import { alterWithWorkspaceView } from '../common/workspace/workspace-view'

export class VideoGenerationReviewLessons1799800000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', async () => {
      await runner.query(
        `ALTER TABLE public.video_generations ADD "review_lessons" jsonb NOT NULL DEFAULT '[]'`,
      )
      await runner.query(
        `COMMENT ON COLUMN public.video_generations.review_lessons IS '最近一次写脚本时采用的已审批审核经验（引用、分组与规则，顺序即提示词中的 L1、L2…），生成前审核按同一批核对'`,
      )
    })
  }

  async down(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', () =>
      runner.query('ALTER TABLE public.video_generations DROP COLUMN IF EXISTS "review_lessons"'),
    )
  }
}
