/**
 * @file 生成前审核图片描述缓存迁移
 * @description 新建工作空间表 video_image_observations（视觉 Agent 对单张审核图片的描述与素材对照结论）及其工作空间视图，(workspace_id, kind, sha256, prompt_version) 唯一，重新审核时未变化的图片不再送 Agent；生成任务增加审核提交时间，供页面计算审核耗时。加列的表同步重建工作空间视图。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'
import { alterWithWorkspaceView, workspaceViewSql } from '../common/workspace/workspace-view'

const TABLE = 'video_image_observations'

const COMMENTS: Record<string, string> = {
  workspace_id: '企业工作空间 ID，历史归属未确认时为空',
  id: '图片描述 id',
  kind: '图片在审核中的用途，见 ReviewImageKind',
  sha256: '图片内容的 sha256；素材对照结论为整组图片（用途、名称与内容）的摘要',
  prompt_version: '生成描述时的提示词版本，提示词变化后旧描述不再使用',
  observation: '视觉 Agent 给出的可观察事实或素材对照结论',
  engine: '给出描述的 Agent 引擎',
  created_at: '创建时间',
}

export class VideoReviewImageCache1798600000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE public.${TABLE} (
      "workspace_id" uuid DEFAULT kf_workspace.current_id(),
      "id" uuid NOT NULL,
      "kind" character varying(16) NOT NULL,
      "sha256" character varying(64) NOT NULL,
      "prompt_version" integer NOT NULL,
      "observation" text NOT NULL,
      "engine" character varying(64) NOT NULL,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "PK_video_image_observations" PRIMARY KEY ("id")
    )`)
    for (const [column, comment] of Object.entries(COMMENTS)) {
      await runner.query(`COMMENT ON COLUMN public.${TABLE}.${column} IS '${comment}'`)
    }
    await runner.query(
      `CREATE INDEX "IDX_video_image_observations_workspace" ON public.${TABLE} ("workspace_id")`,
    )
    await runner.query(
      `CREATE UNIQUE INDEX "IDX_video_image_observations_key" ON public.${TABLE} ("workspace_id", "kind", "sha256", "prompt_version")`,
    )
    await runner.query(`ALTER TABLE public.${TABLE} ADD CONSTRAINT "fk_${TABLE}_workspace"
      FOREIGN KEY ("workspace_id") REFERENCES public.enterprise_profiles("id") ON DELETE RESTRICT`)
    await runner.query(workspaceViewSql(TABLE, 'workspace_id'))

    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', async () => {
      await runner.query(
        'ALTER TABLE public.video_generations ADD IF NOT EXISTS "script_review_started_at" TIMESTAMP WITH TIME ZONE',
      )
      await runner.query(
        `COMMENT ON COLUMN public.video_generations.script_review_started_at IS '最近一次提交脚本校验或生成前审核的时间，供页面计算审核耗时；未提交时为空'`,
      )
    })
  }

  async down(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', () =>
      runner.query(
        'ALTER TABLE public.video_generations DROP COLUMN IF EXISTS "script_review_started_at"',
      ),
    )
    await runner.query(`DROP VIEW IF EXISTS kf_workspace.${TABLE}`)
    await runner.query(`DROP TABLE public.${TABLE}`)
  }
}
