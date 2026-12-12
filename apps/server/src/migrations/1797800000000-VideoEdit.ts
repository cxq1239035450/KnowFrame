/**
 * @file 视频剪辑快照迁移
 * @description 旧任务保留原脚本与成片，首次剪辑时才写入镜头选择和独立字幕轨。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'

export class VideoEdit1797800000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE "video_generations" ADD "edit" jsonb')
    await runner.query(
      "COMMENT ON COLUMN video_generations.edit IS '剪辑快照，含镜头素材 ID、独立字幕轨和原声设置'",
    )
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE "video_generations" DROP COLUMN "edit"')
  }
}
