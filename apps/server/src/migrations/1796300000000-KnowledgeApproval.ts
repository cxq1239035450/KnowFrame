/**
 * @file 入库审批迁移
 * @description 创建入库候选表（source_key 唯一，按状态与创建时间建索引）与采集批次表，并为情报资料增加首次采集到它的批次 id；情报不再直接入库，而是经 bot 校验、Agent 评估与人工审批后写入知识库。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class KnowledgeApproval1796300000000 implements MigrationInterface {
  name = 'KnowledgeApproval1796300000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "knowledge_candidates" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "source" character varying(32) NOT NULL, "source_ref" character varying(128) NOT NULL, "source_key" character varying(128) NOT NULL, "kind" character varying(16) NOT NULL, "title" character varying(500) NOT NULL, "content" text NOT NULL, "source_url" text, "category" character varying(100), "metadata" jsonb NOT NULL DEFAULT '{}', "scorecard" jsonb, "status" character varying(16) NOT NULL, "assessment" jsonb, "assess_error" text, "assess_attempt" integer NOT NULL DEFAULT '0', "decision" character varying(16), "decided_by" character varying(64), "decision_note" text, "decided_at" TIMESTAMP WITH TIME ZONE, "entry_id" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_13ead5de6d7188648a16f619407" PRIMARY KEY ("id")); COMMENT ON COLUMN "knowledge_candidates"."source" IS '来源：intel 采集资料，video-analysis 视频分析'; COMMENT ON COLUMN "knowledge_candidates"."source_ref" IS '来源对象 id：情报资料 id 或视频分析 id'; COMMENT ON COLUMN "knowledge_candidates"."source_key" IS '写入知识库时使用的幂等键'; COMMENT ON COLUMN "knowledge_candidates"."kind" IS '写入后的条目类型：source 外部资料，analysis 视频分析'; COMMENT ON COLUMN "knowledge_candidates"."title" IS '标题'; COMMENT ON COLUMN "knowledge_candidates"."content" IS '待入库的正文'; COMMENT ON COLUMN "knowledge_candidates"."source_url" IS '来源地址'; COMMENT ON COLUMN "knowledge_candidates"."category" IS '写入后的分类'; COMMENT ON COLUMN "knowledge_candidates"."metadata" IS '写入知识版本的元数据（溯源信息、内容哈希等）'; COMMENT ON COLUMN "knowledge_candidates"."scorecard" IS '来源对象的 bot 评分表'; COMMENT ON COLUMN "knowledge_candidates"."status" IS '状态：assessing 评估中，pending 待审批，approved 已入库，rejected 已驳回，failed 评估失败'; COMMENT ON COLUMN "knowledge_candidates"."assessment" IS 'Agent 的入库评估'; COMMENT ON COLUMN "knowledge_candidates"."assess_error" IS '评估失败原因'; COMMENT ON COLUMN "knowledge_candidates"."assess_attempt" IS '已提交的评估次数，用于生成幂等的队列 jobId'; COMMENT ON COLUMN "knowledge_candidates"."decision" IS '人工审批结论：approve 通过，reject 驳回'; COMMENT ON COLUMN "knowledge_candidates"."decided_by" IS '审批人'; COMMENT ON COLUMN "knowledge_candidates"."decision_note" IS '审批备注'; COMMENT ON COLUMN "knowledge_candidates"."decided_at" IS '审批时间'; COMMENT ON COLUMN "knowledge_candidates"."entry_id" IS '审批通过后写入的知识条目 id'; COMMENT ON COLUMN "knowledge_candidates"."created_at" IS '创建时间'; COMMENT ON COLUMN "knowledge_candidates"."updated_at" IS '更新时间'`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_aafb043aa69cf1ae987d7d2e67" ON "knowledge_candidates" ("source_key") `,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_7a59919ed5fc663ab07e433c85" ON "knowledge_candidates" ("status", "created_at") `,
    )
    await queryRunner.query(
      `CREATE TABLE "intel_collections" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "task_id" uuid, "keywords" jsonb NOT NULL, "source_types" jsonb NOT NULL, "collector" character varying(16) NOT NULL, "engine" character varying(64), "status" character varying(16) NOT NULL, "error" text, "item_count" integer NOT NULL DEFAULT '0', "new_item_count" integer NOT NULL DEFAULT '0', "review_status" character varying(16) NOT NULL, "review_scorecard" jsonb, "review_error" text, "review_attempt" integer NOT NULL DEFAULT '0', "review_updated_at" TIMESTAMP WITH TIME ZONE, "candidate_count" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_dd94e3cc7b42c52121a5243fd9c" PRIMARY KEY ("id")); COMMENT ON COLUMN "intel_collections"."task_id" IS '触发采集的任务 id，手动采集为空'; COMMENT ON COLUMN "intel_collections"."keywords" IS '采集关键词'; COMMENT ON COLUMN "intel_collections"."source_types" IS '采集的来源类型'; COMMENT ON COLUMN "intel_collections"."collector" IS '采集方式：agent 或 crawler'; COMMENT ON COLUMN "intel_collections"."engine" IS '实际执行采集的引擎，如 agy、codex、firecrawl'; COMMENT ON COLUMN "intel_collections"."status" IS '状态：collecting 采集中，reviewing 校验中，completed 已完成，failed 采集失败'; COMMENT ON COLUMN "intel_collections"."error" IS '采集失败或提交入库审批失败的原因'; COMMENT ON COLUMN "intel_collections"."item_count" IS '管线处理后的资料数'; COMMENT ON COLUMN "intel_collections"."new_item_count" IS '其中首次采集到的资料数'; COMMENT ON COLUMN "intel_collections"."review_status" IS 'bot 校验状态：pending 待校验，running 校验中，completed 已完成，failed 失败'; COMMENT ON COLUMN "intel_collections"."review_scorecard" IS 'bot 评分表'; COMMENT ON COLUMN "intel_collections"."review_error" IS 'bot 校验失败原因'; COMMENT ON COLUMN "intel_collections"."review_attempt" IS '已提交的校验次数，用于生成幂等的队列 jobId'; COMMENT ON COLUMN "intel_collections"."review_updated_at" IS 'bot 校验状态的更新时间'; COMMENT ON COLUMN "intel_collections"."candidate_count" IS '提交入库审批的候选数'; COMMENT ON COLUMN "intel_collections"."created_at" IS '创建时间'; COMMENT ON COLUMN "intel_collections"."updated_at" IS '更新时间'`,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_6af3bb1e0378af14870dca83b7" ON "intel_collections" ("task_id") `,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_965f4027bd1079c02986813411" ON "intel_collections" ("status") `,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_e858c4a66d9bc78fbc6569a5b4" ON "intel_collections" ("created_at") `,
    )
    await queryRunner.query(`ALTER TABLE "intel_items" ADD "collection_id" uuid`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_items"."collection_id" IS '首次采集到该资料的采集批次 id'`,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_4e18e851dcbd15afa8259d6dfe" ON "intel_items" ("collection_id") `,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_4e18e851dcbd15afa8259d6dfe"`)
    await queryRunner.query(`ALTER TABLE "intel_items" DROP COLUMN "collection_id"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_e858c4a66d9bc78fbc6569a5b4"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_965f4027bd1079c02986813411"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_6af3bb1e0378af14870dca83b7"`)
    await queryRunner.query(`DROP TABLE "intel_collections"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_7a59919ed5fc663ab07e433c85"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_aafb043aa69cf1ae987d7d2e67"`)
    await queryRunner.query(`DROP TABLE "knowledge_candidates"`)
  }
}
