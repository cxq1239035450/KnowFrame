/**
 * @file 产品三视图迁移
 * @description 新增产品三视图图片表 video_product_views（按生成任务、视角、轮次唯一），生成任务记录当前选用的三视图、人工确认的版本与时间以及三视图版本号；历史任务没有三视图，需要先生成并确认后才能生成视频。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class ProductViews1797100000000 implements MigrationInterface {
  name = 'ProductViews1797100000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "video_product_views" ("id" uuid NOT NULL, "generation_id" uuid NOT NULL, "view" character varying(8) NOT NULL, "source" character varying(16) NOT NULL, "round" integer, "status" character varying(16) NOT NULL, "storage_key" character varying(300), "content_type" character varying(32), "sha256" character varying(64), "note" text, "engine" character varying(64), "error" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_video_product_views_id" PRIMARY KEY ("id"))`,
    )
    const comments: Record<string, string> = {
      id: '视图图片 id',
      generation_id: '所属生成任务 id',
      view: '视角，见 ProductView',
      source: '来源，见 ProductViewSource',
      round: 'Agent 生成时生成任务的三视图版本号；人工上传为空',
      status: '状态，见 ProductViewStatus',
      storage_key: '图片的存储 key',
      content_type: '图片的 MIME 类型',
      sha256: '图片内容的 sha256',
      note: '生成时附带的修改意见',
      engine: '生成图片的 Agent 引擎',
      error: '生成失败的原因',
      created_at: '创建时间',
      updated_at: '更新时间',
    }
    for (const [column, comment] of Object.entries(comments)) {
      await queryRunner.query(
        `COMMENT ON COLUMN "video_product_views"."${column}" IS '${comment}'`,
      )
    }
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_video_product_views_generation_view_round" ON "video_product_views" ("generation_id", "view", "round")`,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_video_product_views_generation_created" ON "video_product_views" ("generation_id", "created_at")`,
    )
    await queryRunner.query(
      `ALTER TABLE "video_product_views" ADD CONSTRAINT "FK_video_product_views_generation" FOREIGN KEY ("generation_id") REFERENCES "video_generations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    )

    await queryRunner.query(
      `ALTER TABLE "video_generations" ADD "product_view_ids" jsonb NOT NULL DEFAULT '{}'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."product_view_ids" IS '当前选用的三视图图片 id，按视角索引'`,
    )
    await queryRunner.query(
      `ALTER TABLE "video_generations" ADD "product_views_confirmed_ids" jsonb`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."product_views_confirmed_ids" IS '人工确认时选用的三视图图片 id；与当前选用不一致即视为未确认'`,
    )
    await queryRunner.query(
      `ALTER TABLE "video_generations" ADD "product_views_confirmed_at" TIMESTAMP WITH TIME ZONE`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."product_views_confirmed_at" IS '三视图最近一次人工确认的时间'`,
    )
    await queryRunner.query(
      `ALTER TABLE "video_generations" ADD "product_view_round" integer NOT NULL DEFAULT 0`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."product_view_round" IS '三视图版本号：每次生成、上传或切换版本加 1，写入时作为条件防止并发覆盖，生成的 jobId 也用它'`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "product_view_round"`)
    await queryRunner.query(
      `ALTER TABLE "video_generations" DROP COLUMN "product_views_confirmed_at"`,
    )
    await queryRunner.query(
      `ALTER TABLE "video_generations" DROP COLUMN "product_views_confirmed_ids"`,
    )
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "product_view_ids"`)
    await queryRunner.query(`DROP TABLE "video_product_views"`)
  }
}
