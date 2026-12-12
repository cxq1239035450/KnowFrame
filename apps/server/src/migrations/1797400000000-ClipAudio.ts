/**
 * @file 镜头原生声音开关迁移
 * @description 生成任务新增 clip_audio（HappyWan 是否生成原生声音，默认关闭即静音成片），删除已废弃的 generate_clips；渲染不再有静态图回退，旧值不迁移为新开关。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class ClipAudio1797400000000 implements MigrationInterface {
  name = 'ClipAudio1797400000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "video_generations" ADD "clip_audio" boolean NOT NULL DEFAULT false`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."clip_audio" IS '镜头素材是否由 HappyWan 生成原生声音（环境声、动作声）；成片保留原声，关闭时成片为静音'`,
    )
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "generate_clips"`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "video_generations" ADD "generate_clips" boolean NOT NULL DEFAULT false`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."generate_clips" IS '最近一次渲染是否使用外部生成镜头'`,
    )
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "clip_audio"`)
  }
}
