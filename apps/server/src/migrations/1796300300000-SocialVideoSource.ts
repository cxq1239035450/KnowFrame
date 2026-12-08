/**
 * @file 热门视频数据依据迁移
 * @description 为热门视频增加 data_source 列（page 打开页面核对，search 搜索结果中的页面摘录）；已有视频按 search 处理，不把未标注的数据当作核对过的页面。手写迁移，列定义与实体元数据保持一致。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class SocialVideoSource1796300300000 implements MigrationInterface {
  name = 'SocialVideoSource1796300300000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "intel_social_videos" ADD "data_source" character varying(16) NOT NULL DEFAULT 'search'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_social_videos"."data_source" IS '数据依据：page 打开页面核对，search 搜索结果中的页面摘录'`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "intel_social_videos" DROP COLUMN "data_source"`)
  }
}
