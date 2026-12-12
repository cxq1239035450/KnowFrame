/**
 * @file 成片字幕烧录开关迁移
 * @description 生成任务新增 captions_enabled（成片是否烧录分镜字幕，默认开启）；已有任务按开启处理，行为不变。关闭时脚本仍保留字幕文字供审核参考，只是合成时不烧录。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class CaptionsEnabled1797600000000 implements MigrationInterface {
  name = 'CaptionsEnabled1797600000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "video_generations" ADD "captions_enabled" boolean NOT NULL DEFAULT true`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."captions_enabled" IS '成片是否烧录分镜字幕；关闭时脚本仍写字幕文字供审核参考，合成时不烧录'`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "captions_enabled"`)
  }
}
