/**
 * @file 角色卡迁移
 * @description 新建工作空间表 characters（角色卡，可用角色的名称在工作空间内唯一）与 character_images（角色图片，文件存放在素材库，Agent 生成的设定图按角色与版本号唯一）及其工作空间视图与同企业关联校验；生成任务增加创建时选用角色的名称快照列 characters；更新素材来源相关列的注释（新增角色设定图来源）。加列的表同步重建工作空间视图。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'
import { alterWithWorkspaceView, workspaceViewSql } from '../common/workspace/workspace-view'

const CHARACTERS = 'characters'
const IMAGES = 'character_images'

const CHARACTER_COMMENTS: Record<string, string> = {
  workspace_id: '企业工作空间 ID，历史归属未确认时为空',
  id: '角色 id',
  name: '角色名称，脚本中原样使用并作为分镜资源名称；可用角色在工作空间内唯一',
  appearance: '外观：脸型、发型、肤色、体型等',
  wardrobe: '服装与配饰',
  personality: '性格',
  speaking_tone: '说话语气，角色台词与口播按此书写',
  voice_id: '预留给后续配音的音色 id，当前不使用',
  status: '状态，见 CharacterStatus',
  sheet_round: '设定图生成的版本号，每提交一次生成加 1，用于生成幂等 jobId 并识别过期任务',
  confirmed_sheet_asset_id: '已确认的设定图对应的素材 id；未确认为空，删除该图片时清空',
  created_at: '创建时间',
  updated_at: '更新时间',
}

const IMAGE_COMMENTS: Record<string, string> = {
  workspace_id: '企业工作空间 ID，历史归属未确认时为空',
  id: '角色图片 id',
  character_id: '所属角色 id',
  asset_id: '素材库中的素材 id；Agent 生成中或生成失败的设定图为空',
  role: '用途，见 CharacterImageRole',
  origin: '来源，见 CharacterImageOrigin',
  status: '状态，见 CharacterImageStatus',
  sort_order: '在角色图片中的顺序，从 0 开始',
  round: 'Agent 生成时角色的设定图版本号；上传与素材库选取为空',
  note: '生成时附带的修改意见',
  engine: '生成图片的 Agent 引擎',
  error: '生成失败的原因',
  created_at: '添加时间',
  updated_at: '更新时间',
}

const CHECK = `check_${IMAGES}_refs`

export class Characters1798800000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE public.${CHARACTERS} (
      "workspace_id" uuid DEFAULT kf_workspace.current_id(),
      "id" uuid NOT NULL,
      "name" character varying(40) NOT NULL,
      "appearance" text NOT NULL DEFAULT '',
      "wardrobe" text NOT NULL DEFAULT '',
      "personality" text NOT NULL DEFAULT '',
      "speaking_tone" text NOT NULL DEFAULT '',
      "voice_id" character varying(100),
      "status" character varying(16) NOT NULL,
      "sheet_round" integer NOT NULL DEFAULT '0',
      "confirmed_sheet_asset_id" uuid,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "PK_characters" PRIMARY KEY ("id")
    )`)
    for (const [column, comment] of Object.entries(CHARACTER_COMMENTS)) {
      await runner.query(`COMMENT ON COLUMN public.${CHARACTERS}.${column} IS '${comment}'`)
    }
    await runner.query(
      `CREATE INDEX "IDX_characters_workspace" ON public.${CHARACTERS} ("workspace_id")`,
    )
    await runner.query(
      `CREATE UNIQUE INDEX "IDX_characters_workspace_name_active" ON public.${CHARACTERS} ("workspace_id", "name") WHERE "status" = 'active'`,
    )
    await runner.query(
      `CREATE INDEX "IDX_characters_status_updated_at" ON public.${CHARACTERS} ("status", "updated_at")`,
    )
    await runner.query(`ALTER TABLE public.${CHARACTERS} ADD CONSTRAINT "fk_${CHARACTERS}_workspace"
      FOREIGN KEY ("workspace_id") REFERENCES public.enterprise_profiles("id") ON DELETE RESTRICT`)
    await runner.query(workspaceViewSql(CHARACTERS, 'workspace_id'))

    await runner.query(`CREATE TABLE public.${IMAGES} (
      "workspace_id" uuid DEFAULT kf_workspace.current_id(),
      "id" uuid NOT NULL,
      "character_id" uuid NOT NULL,
      "asset_id" uuid,
      "role" character varying(8) NOT NULL,
      "origin" character varying(16) NOT NULL,
      "status" character varying(16) NOT NULL,
      "sort_order" integer NOT NULL,
      "round" integer,
      "note" text,
      "engine" character varying(64),
      "error" text,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "PK_character_images" PRIMARY KEY ("id")
    )`)
    for (const [column, comment] of Object.entries(IMAGE_COMMENTS)) {
      await runner.query(`COMMENT ON COLUMN public.${IMAGES}.${column} IS '${comment}'`)
    }
    await runner.query(
      `CREATE INDEX "IDX_character_images_workspace" ON public.${IMAGES} ("workspace_id")`,
    )
    await runner.query(
      `CREATE UNIQUE INDEX "IDX_character_images_character_round" ON public.${IMAGES} ("character_id", "round")`,
    )
    await runner.query(
      `CREATE INDEX "IDX_character_images_character_sort" ON public.${IMAGES} ("character_id", "sort_order")`,
    )
    await runner.query(`ALTER TABLE public.${IMAGES} ADD CONSTRAINT "FK_character_images_character"
      FOREIGN KEY ("character_id") REFERENCES public.${CHARACTERS}("id") ON DELETE CASCADE`)
    await runner.query(`ALTER TABLE public.${IMAGES} ADD CONSTRAINT "fk_${IMAGES}_workspace"
      FOREIGN KEY ("workspace_id") REFERENCES public.enterprise_profiles("id") ON DELETE RESTRICT`)
    await runner.query(`CREATE FUNCTION kf_workspace.${CHECK}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM public.${CHARACTERS} WHERE id = NEW.character_id AND workspace_id = NEW.workspace_id
        ) THEN RAISE EXCEPTION '关联记录不在当前企业工作空间' USING ERRCODE = '23503'; END IF;
        IF NEW.asset_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM public.assets WHERE id = NEW.asset_id AND workspace_id = NEW.workspace_id
        ) THEN RAISE EXCEPTION '关联记录不在当前企业工作空间' USING ERRCODE = '23503'; END IF;
        RETURN NEW;
      END $$`)
    await runner.query(`CREATE TRIGGER ${CHECK} BEFORE INSERT OR UPDATE OF character_id, asset_id
      ON public.${IMAGES} FOR EACH ROW EXECUTE FUNCTION kf_workspace.${CHECK}()`)
    await runner.query(workspaceViewSql(IMAGES, 'workspace_id'))

    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', async () => {
      await runner.query('ALTER TABLE public.video_generations ADD "characters" jsonb')
      await runner.query(
        `COMMENT ON COLUMN public.video_generations.characters IS '创建时选用的角色卡（id 与名称快照，最多 3 个）；写脚本时按 id 读取最新设定，为空表示未选用'`,
      )
    })

    await runner.query(
      `COMMENT ON COLUMN public.assets.source IS '来源，见 AssetSource：upload 上传、reference_image 参考图存入、product_view 三视图存入、character_view 角色设定图生成'`,
    )
    await runner.query(
      `COMMENT ON COLUMN public.assets.source_ref IS '从生成任务存入时为来源参考图或三视图版本的 id，角色设定图为角色图片 id，上传为空'`,
    )
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`COMMENT ON COLUMN public.assets.source IS '来源，见 AssetSource'`)
    await runner.query(
      `COMMENT ON COLUMN public.assets.source_ref IS '从生成任务存入时为来源参考图或三视图版本的 id，上传为空'`,
    )
    await alterWithWorkspaceView(runner, 'video_generations', 'enterprise_profile_id', () =>
      runner.query('ALTER TABLE public.video_generations DROP COLUMN IF EXISTS "characters"'),
    )
    await runner.query(`DROP VIEW IF EXISTS kf_workspace.${IMAGES}`)
    await runner.query(`DROP TABLE public.${IMAGES}`)
    await runner.query(`DROP FUNCTION IF EXISTS kf_workspace.${CHECK}()`)
    await runner.query(`DROP VIEW IF EXISTS kf_workspace.${CHARACTERS}`)
    await runner.query(`DROP TABLE public.${CHARACTERS}`)
  }
}
