/**
 * @file 视频工作室迁移
 * @description 创建视频生成任务、成片与成片评分三张表：成片按 sha256 唯一，评分按（成片, 评分人）唯一且各维度分数限定 1–5；生成任务与成片互相引用（删除时置空），评分随成片级联删除。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class VideoStudio1796278983695 implements MigrationInterface {
  name = 'VideoStudio1796278983695'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "video_generations" ("id" uuid NOT NULL, "status" character varying(16) NOT NULL, "failed_stage" character varying(16), "error" text, "input_text" text, "image_key" character varying(300), "image_content_type" character varying(32), "duration_sec" integer NOT NULL, "aspect_ratio" character varying(8) NOT NULL, "placement" character varying(32) NOT NULL, "market" character varying(16) NOT NULL, "output_language" character varying(16) NOT NULL, "title" character varying(120), "image_description" text, "script" text, "shots" jsonb NOT NULL DEFAULT '[]', "video_prompt" text, "negative_prompt" text, "script_engine" character varying(64), "render_engine" character varying(64), "render_id" uuid, "attempt" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_ca888455ca34b6884863d2c477b" PRIMARY KEY ("id")); COMMENT ON COLUMN "video_generations"."id" IS '生成任务 id'; COMMENT ON COLUMN "video_generations"."status" IS '状态，见 VideoGenerationStatus'; COMMENT ON COLUMN "video_generations"."failed_stage" IS '失败所在阶段：script 脚本，video 渲染'; COMMENT ON COLUMN "video_generations"."error" IS '最近一次失败的原因'; COMMENT ON COLUMN "video_generations"."input_text" IS '用户提供的文案'; COMMENT ON COLUMN "video_generations"."image_key" IS '参考图片的存储 key'; COMMENT ON COLUMN "video_generations"."image_content_type" IS '参考图片的 MIME 类型'; COMMENT ON COLUMN "video_generations"."duration_sec" IS '视频时长（秒）'; COMMENT ON COLUMN "video_generations"."aspect_ratio" IS '画幅，见 VideoAspectRatio'; COMMENT ON COLUMN "video_generations"."placement" IS '发布投放位置，见 PublishPlacement'; COMMENT ON COLUMN "video_generations"."market" IS '目标市场，见 PublishMarket'; COMMENT ON COLUMN "video_generations"."output_language" IS '字幕与标题的输出语言，见 OutputLanguage'; COMMENT ON COLUMN "video_generations"."title" IS '视频标题'; COMMENT ON COLUMN "video_generations"."image_description" IS 'Agent 对参考图片的画面描述'; COMMENT ON COLUMN "video_generations"."script" IS '按时间分段的完整脚本'; COMMENT ON COLUMN "video_generations"."shots" IS '首尾相接覆盖整条视频的分段'; COMMENT ON COLUMN "video_generations"."video_prompt" IS '文生视频提示词'; COMMENT ON COLUMN "video_generations"."negative_prompt" IS '负面提示词'; COMMENT ON COLUMN "video_generations"."script_engine" IS '写脚本的 Agent 引擎'; COMMENT ON COLUMN "video_generations"."render_engine" IS '最近一次成片的渲染引擎'; COMMENT ON COLUMN "video_generations"."render_id" IS '最近一次渲染出的成片 id'; COMMENT ON COLUMN "video_generations"."attempt" IS '已提交的脚本与渲染次数，用于生成幂等 jobId'; COMMENT ON COLUMN "video_generations"."created_at" IS '创建时间'; COMMENT ON COLUMN "video_generations"."updated_at" IS '更新时间'`,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_8c9d5540151197075952f5531c" ON "video_generations" ("created_at") `,
    )
    await queryRunner.query(
      `CREATE TABLE "video_renders" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "source" character varying(16) NOT NULL, "generation_id" uuid, "title" character varying(120), "topic" character varying(120), "storage_key" character varying(300) NOT NULL, "content_type" character varying(64) NOT NULL, "bytes" integer NOT NULL, "sha256" character varying(64) NOT NULL, "width" integer, "height" integer, "render_engine" character varying(64), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_1931c3d6dc8b5a0e474e821a723" PRIMARY KEY ("id")); COMMENT ON COLUMN "video_renders"."source" IS '来源：generated 生成任务渲染，uploaded 用户上传'; COMMENT ON COLUMN "video_renders"."generation_id" IS '渲染出该成片的生成任务 id'; COMMENT ON COLUMN "video_renders"."title" IS '标题'; COMMENT ON COLUMN "video_renders"."topic" IS '主题'; COMMENT ON COLUMN "video_renders"."storage_key" IS '视频文件的存储 key'; COMMENT ON COLUMN "video_renders"."content_type" IS '视频文件的 MIME 类型'; COMMENT ON COLUMN "video_renders"."bytes" IS '视频文件字节数'; COMMENT ON COLUMN "video_renders"."sha256" IS '视频文件内容的 sha256，用于去重'; COMMENT ON COLUMN "video_renders"."width" IS '画面宽度（像素），上传的成片未知时为空'; COMMENT ON COLUMN "video_renders"."height" IS '画面高度（像素），上传的成片未知时为空'; COMMENT ON COLUMN "video_renders"."render_engine" IS '渲染引擎，上传的成片为空'; COMMENT ON COLUMN "video_renders"."created_at" IS '登记时间'`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_2529f0aa5323afa587c22637e0" ON "video_renders" ("sha256") `,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_f6a47e6cbea0b6f698beb4aeb4" ON "video_renders" ("created_at") `,
    )
    await queryRunner.query(
      `CREATE TABLE "video_ratings" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "render_id" uuid NOT NULL, "rater_id" character varying(64) NOT NULL, "score_hook" smallint NOT NULL, "score_script" smallint NOT NULL, "score_visual" smallint NOT NULL, "score_audio" smallint NOT NULL, "score_pacing" smallint NOT NULL, "tags" jsonb NOT NULL DEFAULT '[]', "comment" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_321af884042678a12b0ad9ec654" UNIQUE ("render_id", "rater_id"), CONSTRAINT "CHK_a82840f5454b736c7cef8caf77" CHECK ("score_pacing" BETWEEN 1 AND 5), CONSTRAINT "CHK_c0d2ee28d06cb3caa7aec07135" CHECK ("score_audio" BETWEEN 1 AND 5), CONSTRAINT "CHK_fda6219a2c9d697c63b7bb297f" CHECK ("score_visual" BETWEEN 1 AND 5), CONSTRAINT "CHK_fe41230ce2ed7761d7fa917fed" CHECK ("score_script" BETWEEN 1 AND 5), CONSTRAINT "CHK_9e4eec6fef3ff2eecd969b2e5f" CHECK ("score_hook" BETWEEN 1 AND 5), CONSTRAINT "PK_b3c2261193f04d6727bf10e1881" PRIMARY KEY ("id")); COMMENT ON COLUMN "video_ratings"."render_id" IS '被评分的成片 id'; COMMENT ON COLUMN "video_ratings"."rater_id" IS '评分人 id'; COMMENT ON COLUMN "video_ratings"."score_hook" IS '开头吸引力（1–5）'; COMMENT ON COLUMN "video_ratings"."score_script" IS '内容与脚本（1–5）'; COMMENT ON COLUMN "video_ratings"."score_visual" IS '画面与字幕（1–5）'; COMMENT ON COLUMN "video_ratings"."score_audio" IS '配音与声音（1–5）'; COMMENT ON COLUMN "video_ratings"."score_pacing" IS '节奏与时长（1–5）'; COMMENT ON COLUMN "video_ratings"."tags" IS '评价标签'; COMMENT ON COLUMN "video_ratings"."comment" IS '补充评语'; COMMENT ON COLUMN "video_ratings"."created_at" IS '首次评分时间'; COMMENT ON COLUMN "video_ratings"."updated_at" IS '最近一次修改时间'`,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_43f6aebdbbbdf7b0d7aee32d9a" ON "video_ratings" ("created_at") `,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_e5368e5e3aa17e1d4c27aeb04f" ON "video_ratings" ("render_id", "created_at") `,
    )
    await queryRunner.query(
      `ALTER TABLE "video_generations" ADD CONSTRAINT "FK_9e18a72c0228e3d4b66d4f6c644" FOREIGN KEY ("render_id") REFERENCES "video_renders"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    )
    await queryRunner.query(
      `ALTER TABLE "video_renders" ADD CONSTRAINT "FK_5bec3069403b5bceb5513aaae96" FOREIGN KEY ("generation_id") REFERENCES "video_generations"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    )
    await queryRunner.query(
      `ALTER TABLE "video_ratings" ADD CONSTRAINT "FK_38077863a50f30d2e5bc2989cbe" FOREIGN KEY ("render_id") REFERENCES "video_renders"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "video_ratings" DROP CONSTRAINT "FK_38077863a50f30d2e5bc2989cbe"`,
    )
    await queryRunner.query(
      `ALTER TABLE "video_renders" DROP CONSTRAINT "FK_5bec3069403b5bceb5513aaae96"`,
    )
    await queryRunner.query(
      `ALTER TABLE "video_generations" DROP CONSTRAINT "FK_9e18a72c0228e3d4b66d4f6c644"`,
    )
    await queryRunner.query(`DROP INDEX "public"."IDX_e5368e5e3aa17e1d4c27aeb04f"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_43f6aebdbbbdf7b0d7aee32d9a"`)
    await queryRunner.query(`DROP TABLE "video_ratings"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_f6a47e6cbea0b6f698beb4aeb4"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_2529f0aa5323afa587c22637e0"`)
    await queryRunner.query(`DROP TABLE "video_renders"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_8c9d5540151197075952f5531c"`)
    await queryRunner.query(`DROP TABLE "video_generations"`)
  }
}
