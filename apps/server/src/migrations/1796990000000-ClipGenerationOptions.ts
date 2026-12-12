/**
 * @file 镜头生成画质与模型迁移
 * @description 生成任务记录用户选择的 ComfyUI 镜头画质与模型；历史任务为空，表示沿用服务端默认。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class ClipGenerationOptions1796990000000 implements MigrationInterface {
  name = 'ClipGenerationOptions1796990000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "video_generations" ADD "clip_resolution" character varying(8)`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."clip_resolution" IS '镜头生成画质，见 VideoClipResolution；为空沿用服务端默认'`,
    )
    await queryRunner.query(
      `ALTER TABLE "video_generations" ADD "clip_model" character varying(32)`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."clip_model" IS '镜头生成模型，见 VideoClipModel；为空沿用服务端默认'`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "clip_model"`)
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "clip_resolution"`)
  }
}
