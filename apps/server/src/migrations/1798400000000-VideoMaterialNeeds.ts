/**
 * @file 素材拓展迁移
 * @description 新建工作空间表 video_material_needs（素材拓展的需求项）及其工作空间视图与同企业关联校验；视频参考图增加来源列（旧数据按是否引用素材回填为 asset 或 upload）；生成任务增加素材需求分析的版本号与最近一次分析失败原因。加列的表同步重建工作空间视图。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'
import { alterWithWorkspaceView, workspaceViewSql } from '../common/workspace/workspace-view'

const TABLE = 'video_material_needs'

const COMMENTS: Record<string, string> = {
  workspace_id: '企业工作空间 ID，历史归属未确认时为空',
  id: '素材需求 id',
  generation_id: '所属生成任务 id',
  position: '清单中的顺序，从 0 开始',
  shot_indexes: '目标镜头序号（从 0 开始）数组',
  purpose: '用途说明',
  prompt: '生图提示词',
  name: '名称，生成后作为参考图名称与分镜资源名称',
  origin: '来源，见 VideoMaterialNeedOrigin',
  status: '状态，见 VideoMaterialNeedStatus',
  attempt: '已提交生成的次数，用于生成幂等 jobId',
  image_id: '生成成功后加入的参考图 id；参考图删除后仍保留',
  engine: '生成图片的 Agent 引擎',
  error: '最近一次生成失败的原因',
  note: '完成时的补充说明，例如目标镜头已变化、未自动绑定',
  created_at: '创建时间',
  updated_at: '更新时间',
}

const CHECK = `check_${TABLE}_generation_id`

export class VideoMaterialNeeds1798400000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE public.${TABLE} (
      "workspace_id" uuid DEFAULT kf_workspace.current_id(),
      "id" uuid NOT NULL,
      "generation_id" uuid NOT NULL,
      "position" integer NOT NULL,
      "shot_indexes" jsonb NOT NULL,
      "purpose" character varying(60) NOT NULL,
      "prompt" text NOT NULL,
      "name" character varying(40) NOT NULL,
      "origin" character varying(16) NOT NULL,
      "status" character varying(16) NOT NULL,
      "attempt" integer NOT NULL DEFAULT '0',
      "image_id" uuid,
      "engine" character varying(64),
      "error" text,
      "note" text,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "PK_video_material_needs" PRIMARY KEY ("id")
    )`)
    for (const [column, comment] of Object.entries(COMMENTS)) {
      await runner.query(`COMMENT ON COLUMN public.${TABLE}.${column} IS '${comment}'`)
    }
    await runner.query(
      `CREATE INDEX "IDX_video_material_needs_workspace" ON public.${TABLE} ("workspace_id")`,
    )
    await runner.query(
      `CREATE INDEX "IDX_video_material_needs_generation" ON public.${TABLE} ("generation_id", "position")`,
    )
    await runner.query(`ALTER TABLE public.${TABLE} ADD CONSTRAINT "FK_video_material_needs_generation"
      FOREIGN KEY ("generation_id") REFERENCES public.video_generations("id") ON DELETE CASCADE`)
    await runner.query(`ALTER TABLE public.${TABLE} ADD CONSTRAINT "fk_${TABLE}_workspace"
      FOREIGN KEY ("workspace_id") REFERENCES public.enterprise_profiles("id") ON DELETE RESTRICT`)
    await runner.query(`CREATE FUNCTION kf_workspace.${CHECK}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.generation_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM public.video_generations WHERE id = NEW.generation_id AND enterprise_profile_id = NEW.workspace_id
        ) THEN RAISE EXCEPTION '关联记录不在当前企业工作空间' USING ERRCODE = '23503'; END IF;
        RETURN NEW;
      END $$`)
    await runner.query(`CREATE TRIGGER ${CHECK} BEFORE INSERT OR UPDATE OF generation_id
      ON public.${TABLE} FOR EACH ROW EXECUTE FUNCTION kf_workspace.${CHECK}()`)
    await runner.query(workspaceViewSql(TABLE, 'workspace_id'))

    await alterWithWorkspaceView(runner, 'video_reference_images', 'workspace_id', async () => {
      await runner.query(
        `ALTER TABLE public.video_reference_images ADD "origin" character varying(16) NOT NULL DEFAULT 'upload'`,
      )
      await runner.query(
        `UPDATE public.video_reference_images SET origin = 'asset' WHERE asset_id IS NOT NULL`,
      )
      await runner.query(
        `COMMENT ON COLUMN public.video_reference_images.origin IS '来源，见 VideoReferenceOrigin：upload 上传、asset 从素材库添加、ai_generated 素材拓展生成；AI 生成的图片不能作为实拍依据'`,
      )
    })

    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', async () => {
      await runner.query(
        `ALTER TABLE public.video_generations ADD "material_proposal_round" integer NOT NULL DEFAULT '0'`,
      )
      await runner.query(`ALTER TABLE public.video_generations ADD "material_proposal_error" text`)
      await runner.query(
        `COMMENT ON COLUMN public.video_generations.material_proposal_round IS '素材需求分析的版本号，每次请求 Agent 分析加 1，用于生成幂等 jobId'`,
      )
      await runner.query(
        `COMMENT ON COLUMN public.video_generations.material_proposal_error IS '最近一次素材需求分析失败的原因'`,
      )
    })
  }

  async down(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', async () => {
      await runner.query(
        'ALTER TABLE public.video_generations DROP COLUMN IF EXISTS "material_proposal_error"',
      )
      await runner.query(
        'ALTER TABLE public.video_generations DROP COLUMN IF EXISTS "material_proposal_round"',
      )
    })
    await alterWithWorkspaceView(runner, 'video_reference_images', 'workspace_id', () =>
      runner.query('ALTER TABLE public.video_reference_images DROP COLUMN IF EXISTS "origin"'),
    )
    await runner.query(`DROP VIEW IF EXISTS kf_workspace.${TABLE}`)
    await runner.query(`DROP TABLE public.${TABLE}`)
    await runner.query(`DROP FUNCTION IF EXISTS kf_workspace.${CHECK}()`)
  }
}
