/**
 * @file 草稿历史版本迁移
 * @description 生成任务增加草稿版本号 draft_revision（与队列轮次 attempt 独立，草稿内容每变化一次加 1）；新建工作空间表 video_draft_revisions（草稿快照，(generation_id, revision) 唯一）及其工作空间视图与同企业关联校验。回填：已有脚本的任务按当前内容写入版本 0，作为启用草稿历史前的基线。加列的表同步重建工作空间视图。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'
import { alterWithWorkspaceView, workspaceViewSql } from '../common/workspace/workspace-view'

const TABLE = 'video_draft_revisions'

const COMMENTS: Record<string, string> = {
  workspace_id: '企业工作空间 ID，历史归属未确认时为空',
  id: '草稿历史版本 id',
  generation_id: '所属生成任务 id',
  revision: '草稿版本号，对应生成任务的 draft_revision',
  source: '版本来源，见 VideoDraftSource',
  summary: '与上一个保存的版本相比的改动摘要',
  snapshot: '草稿快照：标题、脚本、分镜、提示词与镜头生成设置',
  created_at: '版本保存时间',
}

const CHECK = `check_${TABLE}_refs`

export class VideoDraftRevisions1798900000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', async () => {
      await runner.query(
        `ALTER TABLE public.video_generations ADD "draft_revision" integer NOT NULL DEFAULT '0'`,
      )
      await runner.query(
        `COMMENT ON COLUMN public.video_generations.draft_revision IS '草稿版本号：脚本、分镜、提示词或镜头生成设置每变化一次加 1，保存草稿时作为条件防止覆盖；与 attempt 相互独立'`,
      )
    })

    await runner.query(`CREATE TABLE public.${TABLE} (
      "workspace_id" uuid DEFAULT kf_workspace.current_id(),
      "id" uuid NOT NULL,
      "generation_id" uuid NOT NULL,
      "revision" integer NOT NULL,
      "source" character varying(16) NOT NULL,
      "summary" character varying(200) NOT NULL,
      "snapshot" jsonb NOT NULL,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "PK_video_draft_revisions" PRIMARY KEY ("id")
    )`)
    for (const [column, comment] of Object.entries(COMMENTS)) {
      await runner.query(`COMMENT ON COLUMN public.${TABLE}.${column} IS '${comment}'`)
    }
    await runner.query(
      `CREATE INDEX "IDX_video_draft_revisions_workspace" ON public.${TABLE} ("workspace_id")`,
    )
    await runner.query(
      `CREATE UNIQUE INDEX "IDX_video_draft_revisions_generation_revision" ON public.${TABLE} ("generation_id", "revision")`,
    )
    await runner.query(`ALTER TABLE public.${TABLE} ADD CONSTRAINT "FK_video_draft_revisions_generation"
      FOREIGN KEY ("generation_id") REFERENCES public.video_generations("id") ON DELETE CASCADE`)
    await runner.query(`ALTER TABLE public.${TABLE} ADD CONSTRAINT "fk_${TABLE}_workspace"
      FOREIGN KEY ("workspace_id") REFERENCES public.enterprise_profiles("id") ON DELETE RESTRICT`)
    await runner.query(`CREATE FUNCTION kf_workspace.${CHECK}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM public.video_generations WHERE id = NEW.generation_id AND enterprise_profile_id = NEW.workspace_id
        ) THEN RAISE EXCEPTION '关联记录不在当前企业工作空间' USING ERRCODE = '23503'; END IF;
        RETURN NEW;
      END $$`)
    await runner.query(`CREATE TRIGGER ${CHECK} BEFORE INSERT OR UPDATE OF generation_id
      ON public.${TABLE} FOR EACH ROW EXECUTE FUNCTION kf_workspace.${CHECK}()`)
    await runner.query(workspaceViewSql(TABLE, 'workspace_id'))

    await runner.query(`INSERT INTO public.${TABLE}
      ("workspace_id", "id", "generation_id", "revision", "source", "summary", "snapshot", "created_at")
      SELECT g.enterprise_profile_id, gen_random_uuid(), g.id, 0, 'script', '启用草稿历史前的内容',
        jsonb_build_object(
          'title', g.title,
          'script', g.script,
          'shots', g.shots,
          'videoPrompt', g.video_prompt,
          'negativePrompt', g.negative_prompt,
          'clipAudio', g.clip_audio,
          'captionsEnabled', g.captions_enabled,
          'clipResolution', g.clip_resolution,
          'clipModel', g.clip_model,
          'clipSplitMode', g.clip_split_mode,
          'clipGuideMode', g.clip_guide_mode
        ),
        g.updated_at
      FROM public.video_generations g
      WHERE g.script IS NOT NULL AND g.enterprise_profile_id IS NOT NULL`)
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP VIEW IF EXISTS kf_workspace.${TABLE}`)
    await runner.query(`DROP TABLE public.${TABLE}`)
    await runner.query(`DROP FUNCTION IF EXISTS kf_workspace.${CHECK}()`)
    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', () =>
      runner.query('ALTER TABLE public.video_generations DROP COLUMN IF EXISTS "draft_revision"'),
    )
  }
}
