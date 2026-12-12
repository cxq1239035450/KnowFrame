/**
 * @file ComfyUI 镜头素材迁移
 * @description 新增可恢复的素材任务与显式生成选项，不更改既有任务的默认渲染行为。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class ComfyUiClips1796896677133 implements MigrationInterface {
  name = 'ComfyUiClips1796896677133'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "video_clips" ("id" uuid NOT NULL, "generation_id" uuid NOT NULL, "shot_index" integer NOT NULL, "input_hash" character varying(64) NOT NULL, "request_key" character varying(64) NOT NULL, "request" jsonb NOT NULL, "status" character varying(16) NOT NULL, "external_id" character varying(200), "provider_task_id" character varying(200), "storage_key" character varying(300), "error" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_56f7d18583b7516dda05e8817c5" PRIMARY KEY ("id")); COMMENT ON COLUMN "video_clips"."id" IS '镜头素材任务 id'; COMMENT ON COLUMN "video_clips"."generation_id" IS '所属生成任务 id'; COMMENT ON COLUMN "video_clips"."shot_index" IS '零起始镜头序号'; COMMENT ON COLUMN "video_clips"."input_hash" IS '不含字幕的规范化生成输入哈希'; COMMENT ON COLUMN "video_clips"."request_key" IS '稳定提交键，明确重新生成时创建新键'; COMMENT ON COLUMN "video_clips"."request" IS '生成请求快照，含服务地址与固定工作流版本，不含密钥'; COMMENT ON COLUMN "video_clips"."status" IS '镜头素材状态，见 VideoClipStatus'; COMMENT ON COLUMN "video_clips"."external_id" IS 'ComfyUI prompt id'; COMMENT ON COLUMN "video_clips"."provider_task_id" IS '可取得的云厂商 task id，供人工核对'; COMMENT ON COLUMN "video_clips"."storage_key" IS '已落盘视频的存储 key'; COMMENT ON COLUMN "video_clips"."error" IS '经过脱敏的失败或待核对说明'; COMMENT ON COLUMN "video_clips"."created_at" IS '创建时间'; COMMENT ON COLUMN "video_clips"."updated_at" IS '最近状态更新时间'`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_0cd9b0ae5d31aae545956e0598" ON "video_clips" ("request_key") `,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_1ce6e9a8c39fc0c9f8aabd018b" ON "video_clips" ("generation_id", "input_hash") `,
    )
    await queryRunner.query(
      `ALTER TABLE "video_generations" ADD "generate_clips" boolean NOT NULL DEFAULT false`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."generate_clips" IS '最近一次渲染是否使用外部生成镜头'`,
    )
    await queryRunner.query(
      `ALTER TABLE "video_generations" ADD "regenerate_clip_ids" jsonb NOT NULL DEFAULT '[]'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."regenerate_clip_ids" IS '本轮明确要求重新付费生成的素材 id'`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."regenerate_clip_ids" IS '本轮明确要求重新付费生成的素材 id'`,
    )
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "regenerate_clip_ids"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "video_generations"."generate_clips" IS '最近一次渲染是否使用外部生成镜头'`,
    )
    await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "generate_clips"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_1ce6e9a8c39fc0c9f8aabd018b"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_0cd9b0ae5d31aae545956e0598"`)
    await queryRunner.query(`DROP TABLE "video_clips"`)
  }
}
