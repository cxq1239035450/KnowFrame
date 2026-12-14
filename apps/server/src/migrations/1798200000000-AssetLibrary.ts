/**
 * @file 素材库迁移
 * @description 新建工作空间素材表 assets 及其工作空间视图（同一工作空间按内容 sha256 唯一），并为视频参考图增加可空的来源素材 id。参考图表加列时同步重建它的工作空间视图。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'
import { alterWithWorkspaceView, workspaceViewSql } from '../common/workspace/workspace-view'

const COMMENTS: Record<string, string> = {
  workspace_id: '企业工作空间 ID，历史归属未确认时为空',
  id: '素材 id',
  kind: '素材类型，见 AssetKind',
  name: '素材名称',
  description: '人工填写的画面描述，供挑选素材和 Agent 了解画面',
  tags: '标签（字符串数组）',
  search_text: '小写的名称、描述与 #标签# 拼接，供关键词与标签筛选，随可编辑信息一起更新',
  authenticity: '真实性，见 AssetAuthenticity',
  source: '来源，见 AssetSource',
  source_generation_id: '从生成任务存入时为该任务 id，上传为空',
  source_ref: '从生成任务存入时为来源参考图或三视图版本的 id，上传为空',
  status: '状态，见 AssetStatus',
  storage_key: '文件的存储 key',
  content_type: '文件的 MIME 类型',
  bytes: '文件字节数',
  sha256: '文件内容的 sha256，用于去重',
  width: '图片宽度（像素），无法识别时为空',
  height: '图片高度（像素），无法识别时为空',
  usage_count: '被添加为参考图的次数',
  last_used_at: '最近一次被添加为参考图的时间',
  created_at: '存入时间',
  updated_at: '更新时间',
}

export class AssetLibrary1798200000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE public.assets (
      "workspace_id" uuid DEFAULT kf_workspace.current_id(),
      "id" uuid NOT NULL,
      "kind" character varying(16) NOT NULL,
      "name" character varying(60) NOT NULL,
      "description" text NOT NULL DEFAULT '',
      "tags" jsonb NOT NULL DEFAULT '[]'::jsonb,
      "search_text" text NOT NULL DEFAULT '',
      "authenticity" character varying(16) NOT NULL,
      "source" character varying(24) NOT NULL,
      "source_generation_id" uuid,
      "source_ref" uuid,
      "status" character varying(16) NOT NULL,
      "storage_key" character varying(300) NOT NULL,
      "content_type" character varying(32) NOT NULL,
      "bytes" integer NOT NULL,
      "sha256" character varying(64) NOT NULL,
      "width" integer,
      "height" integer,
      "usage_count" integer NOT NULL DEFAULT '0',
      "last_used_at" TIMESTAMP WITH TIME ZONE,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "PK_da96729a8b113377cfb6a62439c" PRIMARY KEY ("id")
    )`)
    for (const [column, comment] of Object.entries(COMMENTS)) {
      await runner.query(`COMMENT ON COLUMN public.assets.${column} IS '${comment}'`)
    }
    await runner.query(
      'CREATE INDEX "IDX_7813a359043fb3a80f331bc3f3" ON public.assets ("workspace_id")',
    )
    await runner.query(
      'CREATE INDEX "IDX_assets_status_updated_at" ON public.assets ("status", "updated_at")',
    )
    await runner.query(
      'CREATE UNIQUE INDEX "IDX_assets_workspace_sha256" ON public.assets ("workspace_id", "sha256")',
    )
    await runner.query(`ALTER TABLE public.assets ADD CONSTRAINT "fk_assets_workspace"
      FOREIGN KEY ("workspace_id") REFERENCES public.enterprise_profiles("id") ON DELETE RESTRICT`)
    await runner.query(workspaceViewSql('assets', 'workspace_id'))

    await alterWithWorkspaceView(runner, 'video_reference_images', 'workspace_id', async () => {
      await runner.query('ALTER TABLE public.video_reference_images ADD "asset_id" uuid')
      await runner.query(
        `COMMENT ON COLUMN public.video_reference_images.asset_id IS '从素材库添加时为来源素材 id，此时与素材共用存储文件；直接上传为空'`,
      )
    })
  }

  async down(runner: QueryRunner): Promise<void> {
    await alterWithWorkspaceView(runner, 'video_reference_images', 'workspace_id', () =>
      runner.query('ALTER TABLE public.video_reference_images DROP COLUMN "asset_id"'),
    )
    await runner.query('DROP VIEW IF EXISTS kf_workspace.assets')
    await runner.query('DROP TABLE public.assets')
  }
}
