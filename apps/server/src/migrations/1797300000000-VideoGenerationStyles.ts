/**
 * @file 视频生成风格迁移
 * @description 生成任务记录内容风格与画面风格（预设名称或手动填写的文字）；历史任务为空，表示不指定风格。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class VideoGenerationStyles1797300000000 implements MigrationInterface {
  name = 'VideoGenerationStyles1797300000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "video_generations" ADD "content_style" varchar(60)`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."content_style" IS '内容风格：预设名称或手动填写；为空表示不指定'`,
    )
    await queryRunner.query(`ALTER TABLE "video_generations" ADD "visual_style" varchar(60)`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."visual_style" IS '画面风格：预设名称或手动填写；为空表示不指定'`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "visual_style"`)
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "content_style"`)
  }
}
