/**
 * @file 视频分析拆解维度与链接分析
 * @description video_analyses 新增视频来源、爆款内容 id（唯一索引，同一条爆款内容只有一个分析任务）、补充维度、平台数据参考与关键帧时间点列，视频文件相关列改为可空（按链接分析下载完成前为空）；intel_topics 与 intel_collections 新增爆款内容自动拆解的补充维度列。旧的分析记录视为上传来源、没有补充维度。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class VideoAnalysisBreakdown1796717476506 implements MigrationInterface {
  name = 'VideoAnalysisBreakdown1796717476506'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "video_analyses" ADD "origin" character varying(16) NOT NULL DEFAULT 'upload'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_analyses"."origin" IS '视频来源，见 VideoAnalysisOrigin'`,
    )
    await queryRunner.query(`ALTER TABLE "video_analyses" ADD "social_video_id" uuid`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_analyses"."social_video_id" IS '来自爆款内容时对应的内容 id'`,
    )
    await queryRunner.query(
      `ALTER TABLE "video_analyses" ADD "aspects" jsonb NOT NULL DEFAULT '[]'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_analyses"."aspects" IS '分析时选择的补充维度'`,
    )
    await queryRunner.query(`ALTER TABLE "video_analyses" ADD "reference" jsonb`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_analyses"."reference" IS '爆款内容的平台数据（互动数据、文案与评论样本）'`,
    )
    await queryRunner.query(`ALTER TABLE "video_analyses" ADD "frame_times" jsonb`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_analyses"."frame_times" IS 'Agent 分析时查看的关键帧时间点（秒），分析前为空'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_topics" ADD "analysis_aspects" jsonb NOT NULL DEFAULT '["audiovisual","pacing","performer","virality"]'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_topics"."analysis_aspects" IS '爆款内容自动拆解时分析的补充维度（剧本、运镜、产品总是分析）'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_collections" ADD "analysis_aspects" jsonb NOT NULL DEFAULT '[]'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."analysis_aspects" IS '爆款内容新内容自动拆解时分析的补充维度（热点资讯为空）'`,
    )
    await queryRunner.query(`ALTER TABLE "video_analyses" ALTER COLUMN "storage_key" DROP NOT NULL`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_analyses"."storage_key" IS '视频文件的存储 key；按链接分析时下载完成前为空'`,
    )
    await queryRunner.query(
      `ALTER TABLE "video_analyses" ALTER COLUMN "content_type" DROP NOT NULL`,
    )
    await queryRunner.query(`ALTER TABLE "video_analyses" ALTER COLUMN "bytes" DROP NOT NULL`)
    await queryRunner.query(`ALTER TABLE "video_analyses" ALTER COLUMN "sha256" DROP NOT NULL`)
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_7008b4af1cd0d575741ac6ae60" ON "video_analyses" ("social_video_id") `,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_7008b4af1cd0d575741ac6ae60"`)
    // 还没有下载到视频的链接分析无法满足旧表的非空约束，回滚时删除
    await queryRunner.query(`DELETE FROM "video_analyses" WHERE "storage_key" IS NULL`)
    await queryRunner.query(`ALTER TABLE "video_analyses" ALTER COLUMN "sha256" SET NOT NULL`)
    await queryRunner.query(`ALTER TABLE "video_analyses" ALTER COLUMN "bytes" SET NOT NULL`)
    await queryRunner.query(`ALTER TABLE "video_analyses" ALTER COLUMN "content_type" SET NOT NULL`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_analyses"."storage_key" IS '视频文件的存储 key'`,
    )
    await queryRunner.query(`ALTER TABLE "video_analyses" ALTER COLUMN "storage_key" SET NOT NULL`)
    await queryRunner.query(`ALTER TABLE "intel_collections" DROP COLUMN "analysis_aspects"`)
    await queryRunner.query(`ALTER TABLE "intel_topics" DROP COLUMN "analysis_aspects"`)
    await queryRunner.query(`ALTER TABLE "video_analyses" DROP COLUMN "frame_times"`)
    await queryRunner.query(`ALTER TABLE "video_analyses" DROP COLUMN "reference"`)
    await queryRunner.query(`ALTER TABLE "video_analyses" DROP COLUMN "aspects"`)
    await queryRunner.query(`ALTER TABLE "video_analyses" DROP COLUMN "social_video_id"`)
    await queryRunner.query(`ALTER TABLE "video_analyses" DROP COLUMN "origin"`)
  }
}
