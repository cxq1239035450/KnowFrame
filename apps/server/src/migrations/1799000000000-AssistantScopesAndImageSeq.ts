/**
 * @file 助手会话作用范围与参考图序号迁移
 * @description assistant_conversations 增加作用范围 scope_kind（global 首页会话、video_generation 视频生成任务的创作助手会话）与 scope_id，同一企业的同一对象只保留一个会话（部分唯一索引）。video_reference_images 增加任务内序号 seq，供创作助手用 R{seq} / M{seq} 别名指代图片：由插入前触发器从 video_generations.image_seq 计数器取号，删除后不复用；历史数据按上传时间回填。加列的表同步重建工作空间视图。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'
import { alterWithWorkspaceView } from '../common/workspace/workspace-view'

const SEQ_FUNCTION = 'kf_workspace.assign_video_reference_seq'
const SEQ_TRIGGER = 'assign_video_reference_seq'

export class AssistantScopesAndImageSeq1799000000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'assistant_conversations', 'workspace_id', async () => {
      await runner.query(
        `ALTER TABLE public.assistant_conversations ADD "scope_kind" character varying(32) NOT NULL DEFAULT 'global'`,
      )
      await runner.query(`ALTER TABLE public.assistant_conversations ADD "scope_id" uuid`)
      await runner.query(
        `COMMENT ON COLUMN public.assistant_conversations.scope_kind IS '会话作用范围，见 AssistantConversationScope：global 首页会话，video_generation 视频生成任务的创作助手会话'`,
      )
      await runner.query(
        `COMMENT ON COLUMN public.assistant_conversations.scope_id IS '作用范围对应的对象 id，如视频生成任务 id；首页会话为空'`,
      )
    })
    await runner.query(
      `CREATE UNIQUE INDEX "IDX_assistant_conversations_scope" ON public.assistant_conversations ("workspace_id", "scope_kind", "scope_id") WHERE "scope_id" IS NOT NULL`,
    )

    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', async () => {
      await runner.query(
        `ALTER TABLE public.video_generations ADD "image_seq" integer NOT NULL DEFAULT '0'`,
      )
      await runner.query(
        `COMMENT ON COLUMN public.video_generations.image_seq IS '已分配的最大参考图序号；新增参考图时由触发器加 1，删除图片不回退，保证别名不复用'`,
      )
    })
    await alterWithWorkspaceView(runner, 'video_reference_images', 'workspace_id', async () => {
      await runner.query(`ALTER TABLE public.video_reference_images ADD "seq" integer`)
      await runner.query(`UPDATE public.video_reference_images r SET seq = n.seq
        FROM (
          SELECT id, row_number() OVER (PARTITION BY generation_id ORDER BY created_at, id) AS seq
          FROM public.video_reference_images
        ) n
        WHERE r.id = n.id`)
      await runner.query(`ALTER TABLE public.video_reference_images ALTER COLUMN "seq" SET NOT NULL`)
      await runner.query(
        `COMMENT ON COLUMN public.video_reference_images.seq IS '任务内的图片序号，从 1 递增且删除后不复用；创作助手据此生成 R{seq} / M{seq} 别名'`,
      )
    })
    await runner.query(`UPDATE public.video_generations g SET image_seq = m.seq
      FROM (SELECT generation_id, max(seq) AS seq FROM public.video_reference_images GROUP BY generation_id) m
      WHERE g.id = m.generation_id`)
    await runner.query(
      `CREATE UNIQUE INDEX "IDX_video_reference_images_generation_seq" ON public.video_reference_images ("generation_id", "seq")`,
    )
    await runner.query(`CREATE FUNCTION ${SEQ_FUNCTION}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        UPDATE public.video_generations SET image_seq = image_seq + 1
          WHERE id = NEW.generation_id RETURNING image_seq INTO NEW.seq;
        IF NEW.seq IS NULL THEN
          RAISE EXCEPTION '参考图所属的生成任务不存在' USING ERRCODE = '23503';
        END IF;
        RETURN NEW;
      END $$`)
    await runner.query(`CREATE TRIGGER ${SEQ_TRIGGER} BEFORE INSERT ON public.video_reference_images
      FOR EACH ROW EXECUTE FUNCTION ${SEQ_FUNCTION}()`)
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP TRIGGER IF EXISTS ${SEQ_TRIGGER} ON public.video_reference_images`)
    await runner.query(`DROP FUNCTION IF EXISTS ${SEQ_FUNCTION}()`)
    await runner.query(`DROP INDEX IF EXISTS public."IDX_video_reference_images_generation_seq"`)
    await alterWithWorkspaceView(runner, 'video_reference_images', 'workspace_id', () =>
      runner.query('ALTER TABLE public.video_reference_images DROP COLUMN IF EXISTS "seq"'),
    )
    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', () =>
      runner.query('ALTER TABLE public.video_generations DROP COLUMN IF EXISTS "image_seq"'),
    )
    await runner.query(`DROP INDEX IF EXISTS public."IDX_assistant_conversations_scope"`)
    await alterWithWorkspaceView(runner, 'assistant_conversations', 'workspace_id', async () => {
      await runner.query('ALTER TABLE public.assistant_conversations DROP COLUMN IF EXISTS "scope_id"')
      await runner.query(
        'ALTER TABLE public.assistant_conversations DROP COLUMN IF EXISTS "scope_kind"',
      )
    })
  }
}
