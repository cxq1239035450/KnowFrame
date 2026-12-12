/**
 * @file 参考图与镜头生成方式迁移
 * @description 新增视频参考图表 video_reference_images（人工上传的首帧图与参考图），生成任务记录镜头的生成方式（逐镜头拆分或整段一次生成）与第一段的引导方式（参考图或首帧）；产品三视图改为一张设定图，video_product_views.view 新行固定为 sheet，旧的 front/side/back 行只保留历史，生成任务上的选用与确认记录改为 sheet 键（旧的按视角确认不再有效）。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class ReferenceImagesAndClipModes1797200000000 implements MigrationInterface {
  name = 'ReferenceImagesAndClipModes1797200000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "video_reference_images" ("id" uuid NOT NULL, "generation_id" uuid NOT NULL, "role" character varying(16) NOT NULL, "storage_key" character varying(300) NOT NULL, "content_type" character varying(32) NOT NULL, "sha256" character varying(64) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_video_reference_images_id" PRIMARY KEY ("id"))`,
    )
    const comments: Record<string, string> = {
      id: '参考图 id',
      generation_id: '所属生成任务 id',
      role: '用途，见 VideoReferenceRole',
      storage_key: '图片的存储 key',
      content_type: '图片的 MIME 类型',
      sha256: '图片内容的 sha256',
      created_at: '上传时间',
    }
    for (const [column, comment] of Object.entries(comments)) {
      await queryRunner.query(
        `COMMENT ON COLUMN "video_reference_images"."${column}" IS '${comment}'`,
      )
    }
    await queryRunner.query(
      `CREATE INDEX "IDX_video_reference_images_generation_created" ON "video_reference_images" ("generation_id", "created_at")`,
    )
    await queryRunner.query(
      `ALTER TABLE "video_reference_images" ADD CONSTRAINT "FK_video_reference_images_generation" FOREIGN KEY ("generation_id") REFERENCES "video_generations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    )

    await queryRunner.query(
      `ALTER TABLE "video_generations" ADD "clip_split_mode" character varying(16) NOT NULL DEFAULT 'per_shot'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."clip_split_mode" IS '多镜头的生成方式，见 VideoClipSplitMode：per_shot 逐镜头生成后拼接，single 整段一次生成'`,
    )
    await queryRunner.query(
      `ALTER TABLE "video_generations" ADD "clip_guide_mode" character varying(16) NOT NULL DEFAULT 'reference'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."clip_guide_mode" IS '第一段的画面引导方式，见 VideoClipGuideMode：reference 参考图，first_frame 严格使用首帧图'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_product_views"."view" IS '图片类型：sheet 为三视图设定图；front/side/back 为旧版单视角图片，只保留历史'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."product_view_ids" IS '当前选用的三视图设定图 id（sheet 键）'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."product_views_confirmed_ids" IS '人工确认时选用的三视图设定图 id（sheet 键）；与当前选用不一致即视为未确认'`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `COMMENT ON COLUMN "video_product_views"."view" IS '视角，见 ProductView'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."product_view_ids" IS '当前选用的三视图图片 id，按视角索引'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."product_views_confirmed_ids" IS '人工确认时选用的三视图图片 id；与当前选用不一致即视为未确认'`,
    )
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "clip_guide_mode"`)
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "clip_split_mode"`)
    await queryRunner.query(`DROP TABLE "video_reference_images"`)
  }
}
