/**
 * @file 外贸预设与企业画像关联迁移
 * @description 生成任务新增 enterprise_profile_id（写脚本时结合的企业画像，为空时外贸预设任务取最近完成的画像）与 trade_options（外贸预设配置，自由创作为空）；旧任务两列均为空，按自由创作处理。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class VideoTradePresets1797500000000 implements MigrationInterface {
  name = 'VideoTradePresets1797500000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "video_generations" ADD "enterprise_profile_id" uuid`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."enterprise_profile_id" IS '写脚本时结合的企业画像 id；为空时外贸预设任务取最近完成的画像，自由创作不结合画像'`,
    )
    await queryRunner.query(`ALTER TABLE "video_generations" ADD "trade_options" jsonb`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."trade_options" IS '外贸预设配置（内容方向、预设、呈现形式、节奏、语气、运镜、目标采购商、核心信息、询盘动作）；为空表示自由创作'`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "trade_options"`)
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "enterprise_profile_id"`)
  }
}
