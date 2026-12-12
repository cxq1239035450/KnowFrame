/**
 * @file 成片按生成任务去重迁移
 * @description 把 video_renders 上全局唯一的 sha256 索引拆成两个部分唯一索引：上传的成片仍按 sha256 全局去重；生成任务渲染的成片按（generation_id, sha256）去重，避免不同生成任务渲染出相同字节时共用别人的成片记录。手写迁移，索引名与实体声明保持一致。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'

export class VideoRenderDedupeByGeneration1797000000000 implements MigrationInterface {
  name = 'VideoRenderDedupeByGeneration1797000000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_2529f0aa5323afa587c22637e0"`)
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_video_renders_uploaded_sha256" ON "video_renders" ("sha256") WHERE "source" = 'uploaded'`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_video_renders_generation_sha256" ON "video_renders" ("generation_id", "sha256") WHERE "source" = 'generated'`,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_video_renders_sha256" ON "video_renders" ("sha256") `,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_video_renders_sha256"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_video_renders_generation_sha256"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_video_renders_uploaded_sha256"`)
    // 回滚前若已有不同生成任务的同内容成片，重建全局唯一索引会失败，需要先人工合并
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_2529f0aa5323afa587c22637e0" ON "video_renders" ("sha256") `,
    )
  }
}
