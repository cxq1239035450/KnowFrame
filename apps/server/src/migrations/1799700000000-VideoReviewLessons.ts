/**
 * @file 审核经验整理迁移
 * @description 生成任务增加生成前审核建议处理状态 script_review_suggestions（按审核完成时间区分轮次），并重建其工作空间视图；新建工作空间表 video_review_lesson_runs（审核经验整理记录，同一企业同时只能有一条排队或整理中的记录）及其工作空间视图。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'
import { alterWithWorkspaceView, workspaceViewSql } from '../common/workspace/workspace-view'

const TABLE = 'video_review_lesson_runs'

const COMMENTS: Record<string, string> = {
  workspace_id: '企业工作空间 ID，历史归属未确认时为空',
  id: '审核经验整理记录 id',
  trigger: '触发方式，见 VideoReviewLessonTrigger',
  status: '整理状态，见 VideoReviewLessonRunStatus',
  cutoff_at: '统计截止时间：只整理上次完成整理之后、此时间之前完成的审核',
  issue_count: '交给 Agent 的问题数，任务开始前为 0',
  issues: '交给 Agent 的问题快照，任务重试时复用；任务开始前为空',
  lessons: 'Agent 归纳并经规范化的审核经验',
  candidate_ids: '已提交的入库候选 id；为空表示尚未提交，重试时只补做提交',
  error: '整理失败原因',
  created_at: '创建时间',
  completed_at: '整理完成时间',
}

export class VideoReviewLessons1799700000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', async () => {
      await runner.query(
        'ALTER TABLE public.video_generations ADD "script_review_suggestions" jsonb',
      )
      await runner.query(
        `COMMENT ON COLUMN public.video_generations.script_review_suggestions IS '当前一轮生成前审核建议的处理状态：审核完成时间与各条建议（问题序号）的已处理 / 忽略标记；为空表示未标记'`,
      )
    })

    await runner.query(`CREATE TABLE public.${TABLE} (
      "workspace_id" uuid DEFAULT kf_workspace.current_id(),
      "id" uuid NOT NULL,
      "trigger" character varying(16) NOT NULL,
      "status" character varying(16) NOT NULL,
      "cutoff_at" TIMESTAMP WITH TIME ZONE NOT NULL,
      "issue_count" integer NOT NULL DEFAULT '0',
      "issues" jsonb,
      "lessons" jsonb NOT NULL DEFAULT '[]',
      "candidate_ids" jsonb,
      "error" text,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "completed_at" TIMESTAMP WITH TIME ZONE,
      CONSTRAINT "PK_video_review_lesson_runs" PRIMARY KEY ("id")
    )`)
    for (const [column, comment] of Object.entries(COMMENTS)) {
      await runner.query(`COMMENT ON COLUMN public.${TABLE}.${column} IS '${comment}'`)
    }
    await runner.query(
      `CREATE INDEX "IDX_video_review_lesson_runs_workspace" ON public.${TABLE} ("workspace_id")`,
    )
    await runner.query(
      `CREATE INDEX "IDX_video_review_lesson_runs_created_at" ON public.${TABLE} ("created_at")`,
    )
    await runner.query(
      `CREATE UNIQUE INDEX "IDX_video_review_lesson_runs_active" ON public.${TABLE} ("workspace_id") WHERE "status" IN ('pending', 'running')`,
    )
    await runner.query(`ALTER TABLE public.${TABLE} ADD CONSTRAINT "fk_${TABLE}_workspace"
      FOREIGN KEY ("workspace_id") REFERENCES public.enterprise_profiles("id") ON DELETE RESTRICT`)
    await runner.query(workspaceViewSql(TABLE, 'workspace_id'))
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP VIEW IF EXISTS kf_workspace.${TABLE}`)
    await runner.query(`DROP TABLE public.${TABLE}`)
    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', () =>
      runner.query(
        'ALTER TABLE public.video_generations DROP COLUMN IF EXISTS "script_review_suggestions"',
      ),
    )
  }
}
