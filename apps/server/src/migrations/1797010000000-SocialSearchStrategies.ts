/**
 * @file 爆款内容检索策略迁移
 * @description 行业采集配置记录爆款内容采集默认使用的检索策略（历史配置默认全部启用），采集批次记录本次使用的检索策略（历史批次为空，表示未使用）。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class SocialSearchStrategies1797010000000 implements MigrationInterface {
  name = 'SocialSearchStrategies1797010000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "intel_topics" ADD "search_strategies" jsonb NOT NULL DEFAULT '["exclude-seen","rotate-angles","profile-terms"]'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_topics"."search_strategies" IS '爆款内容采集默认使用的检索策略，见 SocialSearchStrategy'`,
    )
    await queryRunner.query(
      `ALTER TABLE "intel_collections" ADD "search_strategies" jsonb NOT NULL DEFAULT '[]'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."search_strategies" IS '爆款内容采集使用的检索策略（热点资讯为空），见 SocialSearchStrategy'`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "intel_collections" DROP COLUMN "search_strategies"`)
    await queryRunner.query(`ALTER TABLE "intel_topics" DROP COLUMN "search_strategies"`)
  }
}
