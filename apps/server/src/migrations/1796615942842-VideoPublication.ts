/**
 * @file 视频发布迁移
 * @description 新增成片发布记录表（同一成片同一投放位置唯一，成片删除时级联删除）与发布数据快照表（按发布记录与同步时间建索引，用于趋势图）。由 migration:generate 生成。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class VideoPublication1796615942842 implements MigrationInterface {
  name = 'VideoPublication1796615942842'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "video_publications" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "render_id" uuid NOT NULL, "generation_id" uuid, "title" character varying(120), "platform" character varying(16) NOT NULL, "placement" character varying(32) NOT NULL, "market" character varying(16) NOT NULL, "caption" text NOT NULL, "hashtags" jsonb NOT NULL DEFAULT '[]', "duration_sec" integer, "status" character varying(16) NOT NULL, "error" text, "publisher_engine" character varying(64), "external_id" character varying(128), "external_url" character varying(2000), "published_at" TIMESTAMP WITH TIME ZONE, "metrics" jsonb, "views" integer NOT NULL DEFAULT '0', "engagement_rate" double precision NOT NULL DEFAULT '0', "metrics_updated_at" TIMESTAMP WITH TIME ZONE, "attempt" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_2fcbb48fb421b489530db6cdf8b" PRIMARY KEY ("id")); COMMENT ON COLUMN "video_publications"."render_id" IS '发布的成片 id'; COMMENT ON COLUMN "video_publications"."generation_id" IS '成片对应的生成任务 id，上传的成片为空'; COMMENT ON COLUMN "video_publications"."title" IS '发布标题，取自成片标题'; COMMENT ON COLUMN "video_publications"."platform" IS '发布平台，见 PublishPlatform'; COMMENT ON COLUMN "video_publications"."placement" IS '投放位置，见 PublishPlacement'; COMMENT ON COLUMN "video_publications"."market" IS '目标市场，见 PublishMarket'; COMMENT ON COLUMN "video_publications"."caption" IS '发布时填写的视频描述'; COMMENT ON COLUMN "video_publications"."hashtags" IS '发布时附带的 Hashtag'; COMMENT ON COLUMN "video_publications"."duration_sec" IS '视频时长（秒），未知为空'; COMMENT ON COLUMN "video_publications"."status" IS '发布状态，见 VideoPublicationStatus'; COMMENT ON COLUMN "video_publications"."error" IS '最近一次发布失败的原因'; COMMENT ON COLUMN "video_publications"."publisher_engine" IS '完成发布的适配器'; COMMENT ON COLUMN "video_publications"."external_id" IS '平台上的视频 id'; COMMENT ON COLUMN "video_publications"."external_url" IS '平台上的视频链接'; COMMENT ON COLUMN "video_publications"."published_at" IS '发布成功的时间'; COMMENT ON COLUMN "video_publications"."metrics" IS '最近一次同步到的视频数据'; COMMENT ON COLUMN "video_publications"."views" IS '最近一次同步的播放量，用于排序'; COMMENT ON COLUMN "video_publications"."engagement_rate" IS '最近一次同步的互动率，用于排序'; COMMENT ON COLUMN "video_publications"."metrics_updated_at" IS '最近一次同步数据的时间'; COMMENT ON COLUMN "video_publications"."attempt" IS '已提交的发布次数，用于生成幂等 jobId'; COMMENT ON COLUMN "video_publications"."created_at" IS '创建时间'; COMMENT ON COLUMN "video_publications"."updated_at" IS '更新时间'`,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_6a6a2ff61b4b188e835ef1c8f8" ON "video_publications" ("status") `,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_9f0e3ca845de79a719ed812518" ON "video_publications" ("created_at") `,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_67b72ddb41e8bee2cb34778eb9" ON "video_publications" ("render_id", "placement") `,
    )
    await queryRunner.query(
      `CREATE TABLE "video_publication_snapshots" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "publication_id" uuid NOT NULL, "captured_at" TIMESTAMP WITH TIME ZONE NOT NULL, "metrics" jsonb NOT NULL, CONSTRAINT "PK_1301f1b2fb2404bc38be5c983ce" PRIMARY KEY ("id")); COMMENT ON COLUMN "video_publication_snapshots"."publication_id" IS '发布记录 id'; COMMENT ON COLUMN "video_publication_snapshots"."captured_at" IS '同步时间'; COMMENT ON COLUMN "video_publication_snapshots"."metrics" IS '同步到的累计视频数据'`,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_cf6c55683d2ea0efdac0a1fc86" ON "video_publication_snapshots" ("publication_id", "captured_at") `,
    )
    await queryRunner.query(
      `ALTER TABLE "video_publications" ADD CONSTRAINT "FK_c661ae1a4276db4f779654948ea" FOREIGN KEY ("render_id") REFERENCES "video_renders"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    )
    await queryRunner.query(
      `ALTER TABLE "video_publication_snapshots" ADD CONSTRAINT "FK_ae1962ebd1d2232b1b11815edb1" FOREIGN KEY ("publication_id") REFERENCES "video_publications"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "video_publication_snapshots" DROP CONSTRAINT "FK_ae1962ebd1d2232b1b11815edb1"`,
    )
    await queryRunner.query(
      `ALTER TABLE "video_publications" DROP CONSTRAINT "FK_c661ae1a4276db4f779654948ea"`,
    )
    await queryRunner.query(`DROP INDEX "public"."IDX_cf6c55683d2ea0efdac0a1fc86"`)
    await queryRunner.query(`DROP TABLE "video_publication_snapshots"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_67b72ddb41e8bee2cb34778eb9"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_9f0e3ca845de79a719ed812518"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_6a6a2ff61b4b188e835ef1c8f8"`)
    await queryRunner.query(`DROP TABLE "video_publications"`)
  }
}
