/**
 * @file 素材图版本迁移
 * @description 新建工作空间表 video_material_versions（素材拓展的图片版本：首次生成与继续优化）及其工作空间视图与同企业关联校验，(need_id, version) 唯一；素材需求增加当前采用的版本号与只增不减的版本序号。回填：已完成且参考图仍存在的需求按参考图当前文件建立已采用的 v1。加列的表同步重建工作空间视图。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'
import { alterWithWorkspaceView, workspaceViewSql } from '../common/workspace/workspace-view'

const TABLE = 'video_material_versions'

const COMMENTS: Record<string, string> = {
  workspace_id: '企业工作空间 ID，历史归属未确认时为空',
  id: '素材图版本 id',
  generation_id: '所属生成任务 id',
  need_id: '所属素材需求 id',
  version: '版本号，从 1 开始；1 为首次生成',
  base_version: '继续优化时作为基础的版本号（提交时采用的版本）；v1 为空',
  instruction: '继续优化的修改说明；v1 为空',
  status: '状态，见 VideoMaterialNeedStatus',
  storage_key: '版本图片的存储 key',
  content_type: '版本图片的 MIME 类型',
  sha256: '版本图片内容的 sha256',
  engine: '生成图片的 Agent 引擎',
  error: '生成失败的原因',
  created_at: '创建时间',
  updated_at: '更新时间',
}

const CHECK = `check_${TABLE}_refs`

export class VideoMaterialVersions1798500000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE public.${TABLE} (
      "workspace_id" uuid DEFAULT kf_workspace.current_id(),
      "id" uuid NOT NULL,
      "generation_id" uuid NOT NULL,
      "need_id" uuid NOT NULL,
      "version" integer NOT NULL,
      "base_version" integer,
      "instruction" text,
      "status" character varying(16) NOT NULL,
      "storage_key" character varying(300),
      "content_type" character varying(32),
      "sha256" character varying(64),
      "engine" character varying(64),
      "error" text,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "PK_video_material_versions" PRIMARY KEY ("id")
    )`)
    for (const [column, comment] of Object.entries(COMMENTS)) {
      await runner.query(`COMMENT ON COLUMN public.${TABLE}.${column} IS '${comment}'`)
    }
    await runner.query(
      `CREATE INDEX "IDX_video_material_versions_workspace" ON public.${TABLE} ("workspace_id")`,
    )
    await runner.query(
      `CREATE UNIQUE INDEX "IDX_video_material_versions_need_version" ON public.${TABLE} ("need_id", "version")`,
    )
    await runner.query(`ALTER TABLE public.${TABLE} ADD CONSTRAINT "FK_video_material_versions_generation"
      FOREIGN KEY ("generation_id") REFERENCES public.video_generations("id") ON DELETE CASCADE`)
    await runner.query(`ALTER TABLE public.${TABLE} ADD CONSTRAINT "FK_video_material_versions_need"
      FOREIGN KEY ("need_id") REFERENCES public.video_material_needs("id") ON DELETE CASCADE`)
    await runner.query(`ALTER TABLE public.${TABLE} ADD CONSTRAINT "fk_${TABLE}_workspace"
      FOREIGN KEY ("workspace_id") REFERENCES public.enterprise_profiles("id") ON DELETE RESTRICT`)
    await runner.query(`CREATE FUNCTION kf_workspace.${CHECK}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM public.video_generations WHERE id = NEW.generation_id AND enterprise_profile_id = NEW.workspace_id
        ) OR NOT EXISTS (
          SELECT 1 FROM public.video_material_needs
          WHERE id = NEW.need_id AND generation_id = NEW.generation_id AND workspace_id = NEW.workspace_id
        ) THEN RAISE EXCEPTION '关联记录不在当前企业工作空间' USING ERRCODE = '23503'; END IF;
        RETURN NEW;
      END $$`)
    await runner.query(`CREATE TRIGGER ${CHECK} BEFORE INSERT OR UPDATE OF generation_id, need_id
      ON public.${TABLE} FOR EACH ROW EXECUTE FUNCTION kf_workspace.${CHECK}()`)
    await runner.query(workspaceViewSql(TABLE, 'workspace_id'))

    await alterWithWorkspaceView(runner, 'video_material_needs', 'workspace_id', async () => {
      await runner.query(`ALTER TABLE public.video_material_needs ADD "adopted_version" integer`)
      await runner.query(
        `ALTER TABLE public.video_material_needs ADD "version_seq" integer NOT NULL DEFAULT '0'`,
      )
      await runner.query(
        `COMMENT ON COLUMN public.video_material_needs.adopted_version IS '参考图当前采用的版本号；首次生成完成前为空'`,
      )
      await runner.query(
        `COMMENT ON COLUMN public.video_material_needs.version_seq IS '已分配的最大版本号，只增不减，用于继续优化的版本号与幂等 jobId'`,
      )
    })

    // 首次生成的文件就是参考图当前的文件；参考图已删除的需求没有可继续优化的基础，不回填
    await runner.query(`INSERT INTO public.${TABLE}
      ("workspace_id", "id", "generation_id", "need_id", "version", "status",
       "storage_key", "content_type", "sha256", "engine", "created_at", "updated_at")
      SELECT n.workspace_id, gen_random_uuid(), n.generation_id, n.id, 1, 'completed',
        r.storage_key, r.content_type, r.sha256, n.engine, n.updated_at, n.updated_at
      FROM public.video_material_needs n
      JOIN public.video_reference_images r ON r.id = n.image_id AND r.generation_id = n.generation_id
      WHERE n.status = 'completed' AND n.workspace_id IS NOT NULL`)
    await runner.query(`UPDATE public.video_material_needs n
      SET adopted_version = 1, version_seq = 1
      WHERE EXISTS (SELECT 1 FROM public.${TABLE} v WHERE v.need_id = n.id AND v.version = 1)`)
  }

  async down(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'video_material_needs', 'workspace_id', async () => {
      await runner.query(
        'ALTER TABLE public.video_material_needs DROP COLUMN IF EXISTS "version_seq"',
      )
      await runner.query(
        'ALTER TABLE public.video_material_needs DROP COLUMN IF EXISTS "adopted_version"',
      )
    })
    await runner.query(`DROP VIEW IF EXISTS kf_workspace.${TABLE}`)
    await runner.query(`DROP TABLE public.${TABLE}`)
    await runner.query(`DROP FUNCTION IF EXISTS kf_workspace.${CHECK}()`)
  }
}
