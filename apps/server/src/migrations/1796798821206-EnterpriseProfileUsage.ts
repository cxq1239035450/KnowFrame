/**
 * @file 企业画像使用迁移
 * @description 移除 enterprise_matches 表（企业画像的爆款匹配功能整体下线）；intel_collections 与 video_analyses 新增 profile_id 列，记录创建时指定的企业画像。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class EnterpriseProfileUsage1796798821206 implements MigrationInterface {
  name = 'EnterpriseProfileUsage1796798821206'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "enterprise_matches"`)
    await queryRunner.query(`ALTER TABLE "intel_collections" ADD "profile_id" uuid`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."profile_id" IS '结合的企业画像 id，未指定为 null（执行时取最近完成的画像）'`,
    )
    await queryRunner.query(`ALTER TABLE "video_analyses" ADD "profile_id" uuid`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_analyses"."profile_id" IS '结合的企业画像 id，未指定为 null（执行时取最近完成的画像）'`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "video_analyses" DROP COLUMN "profile_id"`)
    await queryRunner.query(`ALTER TABLE "intel_collections" DROP COLUMN "profile_id"`)
    await queryRunner.query(
      `CREATE TABLE "enterprise_matches" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "profile_id" uuid NOT NULL, "social_video_id" uuid NOT NULL, "analysis_id" uuid, "video" jsonb NOT NULL, "status" character varying(16) NOT NULL, "attempt" integer NOT NULL DEFAULT '1', "profile_revision" integer NOT NULL DEFAULT '0', "judgement" jsonb, "recheck" jsonb, "score" integer, "verdict" character varying(16), "confidence" character varying(16), "decision_source" character varying(16), "manual_verdict" character varying(16), "manual_note" text, "error" text, "engine" character varying(64), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_07bbe0bd83a782d81581572bf47" PRIMARY KEY ("id")); COMMENT ON COLUMN "enterprise_matches"."profile_id" IS '企业画像 id'; COMMENT ON COLUMN "enterprise_matches"."social_video_id" IS '爆款内容 id'; COMMENT ON COLUMN "enterprise_matches"."analysis_id" IS '评判时使用的拆解（视频分析）id，未拆解为空'; COMMENT ON COLUMN "enterprise_matches"."video" IS '评判时的爆款内容快照（标题、链接、版位、账号、互动数据、标签）'; COMMENT ON COLUMN "enterprise_matches"."status" IS '状态：judging 首轮评判中，rechecking 评论二次分析中，completed 已完成，failed 失败'; COMMENT ON COLUMN "enterprise_matches"."attempt" IS '已提交的评判次数，用于生成幂等的队列 jobId'; COMMENT ON COLUMN "enterprise_matches"."profile_revision" IS '评判依据的企业画像内容版本'; COMMENT ON COLUMN "enterprise_matches"."judgement" IS '首轮多维度评判'; COMMENT ON COLUMN "enterprise_matches"."recheck" IS '评论二次分析，首轮能确定时为空'; COMMENT ON COLUMN "enterprise_matches"."score" IS '按维度权重计算的匹配分 0–100'; COMMENT ON COLUMN "enterprise_matches"."verdict" IS '系统结论：fit 符合，uncertain 待确认，unfit 不符合'; COMMENT ON COLUMN "enterprise_matches"."confidence" IS '系统结论的置信度'; COMMENT ON COLUMN "enterprise_matches"."decision_source" IS '系统结论来源：judge 首轮评判，comments 评论二次分析'; COMMENT ON COLUMN "enterprise_matches"."manual_verdict" IS '人工判定，优先于系统结论'; COMMENT ON COLUMN "enterprise_matches"."manual_note" IS '人工判定的说明'; COMMENT ON COLUMN "enterprise_matches"."error" IS '评判失败的原因'; COMMENT ON COLUMN "enterprise_matches"."engine" IS '完成评判的 Agent 引擎'; COMMENT ON COLUMN "enterprise_matches"."created_at" IS '创建时间'; COMMENT ON COLUMN "enterprise_matches"."updated_at" IS '更新时间'`,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_804d4df1fb67bce77664dc4402" ON "enterprise_matches" ("profile_id", "score") `,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_97ead803c7ef22e5af033930df" ON "enterprise_matches" ("profile_id", "social_video_id") `,
    )
  }
}
