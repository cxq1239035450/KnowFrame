/**
 * @file 视频分析迁移
 * @description 创建视频分析表（上传视频、分析结果、bot 校验评分表与入库候选 id，sha256 不唯一），并为视频生成任务增加写脚本时引用的知识库资料与 bot 脚本校验字段。手写迁移，列定义与实体元数据保持一致，之后生成迁移不应再出现差异。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

const GENERATION_COLUMNS: ReadonlyArray<{ name: string; definition: string; comment: string }> = [
  {
    name: 'citations',
    definition: `jsonb NOT NULL DEFAULT '[]'`,
    comment: '写脚本时参考的知识库资料（条目 id、版本、标题、来源）',
  },
  {
    name: 'script_review_status',
    definition: 'character varying(16)',
    comment: 'bot 脚本校验状态，见 BotReviewStatus；为空表示尚未提交校验',
  },
  {
    name: 'script_review_scorecard',
    definition: 'jsonb',
    comment: 'bot 对当前脚本给出的评分表',
  },
  { name: 'script_review_error', definition: 'text', comment: '最近一次脚本校验失败的原因' },
  {
    name: 'script_review_attempt',
    definition: `integer NOT NULL DEFAULT '0'`,
    comment: '已提交的脚本校验次数，用于生成幂等 jobId',
  },
  {
    name: 'script_review_updated_at',
    definition: 'TIMESTAMP WITH TIME ZONE',
    comment: '脚本校验状态最近一次变化的时间',
  },
]

export class VideoAnalysis1796300100000 implements MigrationInterface {
  name = 'VideoAnalysis1796300100000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "video_analyses" ("id" uuid NOT NULL, "title" character varying(120) NOT NULL, "source_url" character varying(2000), "note" text, "storage_key" character varying(300) NOT NULL, "content_type" character varying(64) NOT NULL, "bytes" integer NOT NULL, "sha256" character varying(64) NOT NULL, "duration_sec" double precision, "width" integer, "height" integer, "status" character varying(16) NOT NULL, "error" text, "engine" character varying(64), "result" jsonb, "attempt" integer NOT NULL DEFAULT '0', "review_status" character varying(16), "review_scorecard" jsonb, "review_error" text, "review_attempt" integer NOT NULL DEFAULT '0', "review_updated_at" TIMESTAMP WITH TIME ZONE, "candidate_id" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_cdfbbf03ffc1b4e84502df0cddb" PRIMARY KEY ("id")); COMMENT ON COLUMN "video_analyses"."id" IS '分析任务 id'; COMMENT ON COLUMN "video_analyses"."title" IS '标题'; COMMENT ON COLUMN "video_analyses"."source_url" IS '视频的原始链接'; COMMENT ON COLUMN "video_analyses"."note" IS '用户填写的分析关注点'; COMMENT ON COLUMN "video_analyses"."storage_key" IS '视频文件的存储 key'; COMMENT ON COLUMN "video_analyses"."content_type" IS '视频文件的 MIME 类型'; COMMENT ON COLUMN "video_analyses"."bytes" IS '视频文件字节数'; COMMENT ON COLUMN "video_analyses"."sha256" IS '视频文件内容的 sha256'; COMMENT ON COLUMN "video_analyses"."duration_sec" IS '视频时长（秒），分析前为空'; COMMENT ON COLUMN "video_analyses"."width" IS '画面宽度（像素），分析前为空'; COMMENT ON COLUMN "video_analyses"."height" IS '画面高度（像素），分析前为空'; COMMENT ON COLUMN "video_analyses"."status" IS '状态，见 VideoAnalysisStatus'; COMMENT ON COLUMN "video_analyses"."error" IS '最近一次分析失败的原因'; COMMENT ON COLUMN "video_analyses"."engine" IS '完成分析的 Agent 引擎'; COMMENT ON COLUMN "video_analyses"."result" IS 'Agent 输出的结构化分析结果'; COMMENT ON COLUMN "video_analyses"."attempt" IS '已提交的分析次数，用于生成幂等 jobId'; COMMENT ON COLUMN "video_analyses"."review_status" IS 'bot 校验状态，见 BotReviewStatus；为空表示尚未提交校验'; COMMENT ON COLUMN "video_analyses"."review_scorecard" IS 'bot 对分析结果给出的评分表'; COMMENT ON COLUMN "video_analyses"."review_error" IS '最近一次校验失败的原因'; COMMENT ON COLUMN "video_analyses"."review_attempt" IS '已提交的校验次数，用于生成幂等 jobId'; COMMENT ON COLUMN "video_analyses"."review_updated_at" IS '校验状态最近一次变化的时间'; COMMENT ON COLUMN "video_analyses"."candidate_id" IS '提交入库审批后生成的知识库候选 id'; COMMENT ON COLUMN "video_analyses"."created_at" IS '创建时间'; COMMENT ON COLUMN "video_analyses"."updated_at" IS '更新时间'`,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_1b20b24f288e6714e7513c1854" ON "video_analyses" ("created_at") `,
    )
    for (const column of GENERATION_COLUMNS) {
      await queryRunner.query(
        `ALTER TABLE "video_generations" ADD "${column.name}" ${column.definition}`,
      )
      await queryRunner.query(
        `COMMENT ON COLUMN "video_generations"."${column.name}" IS '${column.comment}'`,
      )
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const column of [...GENERATION_COLUMNS].reverse()) {
      await queryRunner.query(`ALTER TABLE "video_generations" DROP COLUMN "${column.name}"`)
    }
    await queryRunner.query(`DROP INDEX "public"."IDX_1b20b24f288e6714e7513c1854"`)
    await queryRunner.query(`DROP TABLE "video_analyses"`)
  }
}
