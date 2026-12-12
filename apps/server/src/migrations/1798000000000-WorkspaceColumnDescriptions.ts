/**
 * @file 企业归属列说明与默认值迁移
 * @description 更新五个原有归属字段的说明。为子表提供返回 UUID 的稳定函数，避免 TypeORM 反向读取默认表达式时丢失类型转换并重复重建外键。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'

const TABLES = [
  'video_renders',
  'video_reference_images',
  'video_publications',
  'video_publication_snapshots',
  'video_product_views',
  'video_clips',
  'intel_topics',
  'intel_social_videos',
  'intel_items',
  'knowledge_versions',
  'intel_audience_personas',
  'video_ratings',
  'assistant_conversations',
  'assistant_messages',
] as const

export class WorkspaceColumnDescriptions1798000000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE FUNCTION kf_workspace.current_id() RETURNS uuid LANGUAGE SQL STABLE AS $$
       SELECT NULLIF(current_setting('knowframe.workspace_id', true), '')::uuid
    $$`)
    for (const table of TABLES) {
      await queryRunner.query(
        `ALTER TABLE public.${table} ALTER COLUMN workspace_id SET DEFAULT kf_workspace.current_id()`,
      )
    }
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."enterprise_profile_id" IS '所属企业工作空间 ID，创作与剪辑沿用此归属'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_analyses"."profile_id" IS '所属企业工作空间 ID，分析与入库沿用此归属'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "knowledge_candidates"."profile_id" IS '所属企业工作空间 ID，审批时不可更改'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "knowledge_entries"."profile_id" IS '所属企业工作空间 ID，历史未归属内容不可见'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."profile_id" IS '所属企业工作空间 ID，采集与入库沿用此归属'`,
    )
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."profile_id" IS '结合的企业画像 id，未指定为 null（执行时取最近完成的画像）'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "knowledge_entries"."profile_id" IS '归属企业画像 id；为空表示通用内容，对所有企业可见'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "knowledge_candidates"."profile_id" IS '归属企业画像 id；为空表示通用内容，对所有企业可见'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_analyses"."profile_id" IS '结合的企业画像 id，未指定为 null（执行时取最近完成的画像）'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."enterprise_profile_id" IS '写脚本时结合的企业画像 id；为空时外贸预设任务取最近完成的画像，自由创作不结合画像'`,
    )
    for (const table of TABLES) {
      await queryRunner.query(
        `ALTER TABLE public.${table} ALTER COLUMN workspace_id SET DEFAULT NULLIF(current_setting('knowframe.workspace_id', true), '')::uuid`,
      )
    }
    await queryRunner.query('DROP FUNCTION kf_workspace.current_id()')
  }
}
