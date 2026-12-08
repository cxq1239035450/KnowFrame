/**
 * @file 爆款规律总结状态与视频发布文案迁移
 * @description 采集批次增加爆款规律总结状态与提交次数（已有总结或失败原因的旧批次按结果回填状态）；视频生成任务增加关联行业、发布文案、推荐 Hashtag、创作依据，以及写脚本时参考的行业版位画像与爆款规律引用。由 migration:generate 生成后人工补充回填语句。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class TrendSummaryPublishCopy1796573291546 implements MigrationInterface {
  name = 'TrendSummaryPublishCopy1796573291546'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "video_generations" ADD "topic_id" uuid`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."topic_id" IS '关联的行业采集配置 id；为空时只取通用的画像与爆款规律'`,
    )
    await queryRunner.query(`ALTER TABLE "video_generations" ADD "publish_copy" text`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."publish_copy" IS '发布到平台时填写的视频描述'`,
    )
    await queryRunner.query(
      `ALTER TABLE "video_generations" ADD "hashtags" jsonb NOT NULL DEFAULT '[]'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."hashtags" IS '推荐 Hashtag，形如 #skincare'`,
    )
    await queryRunner.query(`ALTER TABLE "video_generations" ADD "creative_basis" jsonb`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."creative_basis" IS '创作依据：开场钩子模式、创作思路与参考资料编号'`,
    )
    await queryRunner.query(`ALTER TABLE "video_generations" ADD "persona_citation" jsonb`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."persona_citation" IS '写脚本时参考的行业版位画像（条目 id、版本）'`,
    )
    await queryRunner.query(`ALTER TABLE "video_generations" ADD "trend_citation" jsonb`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."trend_citation" IS '写脚本时参考的爆款规律总结（条目 id、版本）'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_collections" ADD "summary_status" character varying(16) NOT NULL DEFAULT 'none'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."summary_status" IS '爆款规律总结状态：none 无，generating 生成中，completed 已完成，failed 失败'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_collections" ADD "summary_attempt" integer NOT NULL DEFAULT '0'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."summary_attempt" IS '已提交的爆款规律总结次数，用于生成幂等的队列 jobId'`,
    )
    // 按已有结果回填状态；次数记为 1，之后重试的 jobId 不会与旧任务冲突
    await queryRunner.query(
      `UPDATE "intel_collections" SET "summary_status" = 'completed', "summary_attempt" = 1 WHERE "trend_summary" IS NOT NULL`,
    )
    await queryRunner.query(
      `UPDATE "intel_collections" SET "summary_status" = 'failed', "summary_attempt" = 1 WHERE "trend_summary" IS NULL AND "summary_error" IS NOT NULL`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."summary_attempt" IS '已提交的爆款规律总结次数，用于生成幂等的队列 jobId'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_collections" DROP COLUMN "summary_attempt"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."summary_status" IS '爆款规律总结状态：none 无，generating 生成中，completed 已完成，failed 失败'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_collections" DROP COLUMN "summary_status"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."trend_citation" IS '写脚本时参考的爆款规律总结（条目 id、版本）'`,
    )
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "trend_citation"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."persona_citation" IS '写脚本时参考的行业版位画像（条目 id、版本）'`,
    )
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "persona_citation"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."creative_basis" IS '创作依据：开场钩子模式、创作思路与参考资料编号'`,
    )
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "creative_basis"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."hashtags" IS '推荐 Hashtag，形如 #skincare'`,
    )
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "hashtags"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."publish_copy" IS '发布到平台时填写的视频描述'`,
    )
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "publish_copy"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."topic_id" IS '关联的行业采集配置 id；为空时只取通用的画像与爆款规律'`,
    )
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "topic_id"`)
  }
}
