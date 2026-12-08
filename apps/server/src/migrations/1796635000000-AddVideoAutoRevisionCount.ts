/**
 * @file 为视频生成任务新增自动修订次数字段
 * @description 在 video_generations 表添加 auto_revision_count 列，记录由 bot 校验自动触发的脚本修订轮数，防止无限循环修订。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddVideoAutoRevisionCount1796635000000 implements MigrationInterface {
  name = 'AddVideoAutoRevisionCount1796635000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "video_generations" ADD "auto_revision_count" integer NOT NULL DEFAULT '0'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."auto_revision_count" IS '由 bot 校验自动触发的脚本修订次数'`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "auto_revision_count"`)
  }
}
