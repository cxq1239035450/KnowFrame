/**
 * @file 初始化迁移
 * @description 启用 pgvector 扩展，创建任务、审核记录、情报资料、知识条目与知识版本表；手写知识版本向量的 HNSW 索引（TypeORM 无法从实体生成）。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class Init1796260390201 implements MigrationInterface {
  name = 'Init1796260390201'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS vector`)
    await queryRunner.query(
      `CREATE TABLE "tasks" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "title" character varying(200) NOT NULL, "requirement" text NOT NULL, "keywords" jsonb NOT NULL, "status" character varying(32) NOT NULL, "plan" jsonb NOT NULL, "deliverable" jsonb, "rework_round" integer NOT NULL DEFAULT '0', "failure_reason" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_8d12ff38fcc62aaba2cab748772" PRIMARY KEY ("id")); COMMENT ON COLUMN "tasks"."title" IS '任务标题'; COMMENT ON COLUMN "tasks"."requirement" IS '需求描述'; COMMENT ON COLUMN "tasks"."keywords" IS '采集关键词'; COMMENT ON COLUMN "tasks"."status" IS '任务状态，见 TaskStatus'; COMMENT ON COLUMN "tasks"."plan" IS '执行计划'; COMMENT ON COLUMN "tasks"."deliverable" IS '最近一轮的成片交付物'; COMMENT ON COLUMN "tasks"."rework_round" IS '已返工轮数，首轮制作为 0'; COMMENT ON COLUMN "tasks"."failure_reason" IS '失败或转人工的原因'; COMMENT ON COLUMN "tasks"."created_at" IS '创建时间'; COMMENT ON COLUMN "tasks"."updated_at" IS '更新时间'`,
    )
    await queryRunner.query(`CREATE INDEX "IDX_6086c8dafbae729a930c04d865" ON "tasks" ("status") `)
    await queryRunner.query(
      `CREATE TABLE "knowledge_entries" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "kind" character varying(16) NOT NULL, "title" character varying(500) NOT NULL, "category" character varying(100), "source_key" character varying(128) NOT NULL, "current_version" integer NOT NULL DEFAULT '1', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_5c344c4dc5439f5679927ad1f40" PRIMARY KEY ("id")); COMMENT ON COLUMN "knowledge_entries"."kind" IS '条目类型：source 外部资料，work 归档作品'; COMMENT ON COLUMN "knowledge_entries"."title" IS '标题'; COMMENT ON COLUMN "knowledge_entries"."category" IS '分类'; COMMENT ON COLUMN "knowledge_entries"."source_key" IS '幂等键：资料为 intel:<内容哈希>，作品为 task:<任务 id>'; COMMENT ON COLUMN "knowledge_entries"."current_version" IS '当前生效的版本号'; COMMENT ON COLUMN "knowledge_entries"."created_at" IS '创建时间'; COMMENT ON COLUMN "knowledge_entries"."updated_at" IS '更新时间'`,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_3bf1b170041371e2db11d32f73" ON "knowledge_entries" ("source_key") `,
    )
    await queryRunner.query(
      `CREATE TABLE "intel_items" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "task_id" uuid, "title" character varying(500) NOT NULL, "content" text NOT NULL, "content_hash" character varying(64) NOT NULL, "source_type" character varying(32) NOT NULL, "source_url" text NOT NULL, "source_name" character varying(200) NOT NULL, "fetched_at" TIMESTAMP WITH TIME ZONE NOT NULL, "published_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_9d81e2d4e7c6fa4cdc13c5874e3" PRIMARY KEY ("id")); COMMENT ON COLUMN "intel_items"."task_id" IS '首次采集到该资料的任务 id'; COMMENT ON COLUMN "intel_items"."title" IS '标题'; COMMENT ON COLUMN "intel_items"."content" IS '清洗后的正文'; COMMENT ON COLUMN "intel_items"."content_hash" IS '归一化正文的 sha256，用于去重'; COMMENT ON COLUMN "intel_items"."source_type" IS '来源类型：industry 行业，competitor 竞品，reference 参考'; COMMENT ON COLUMN "intel_items"."source_url" IS '来源地址'; COMMENT ON COLUMN "intel_items"."source_name" IS '来源名称'; COMMENT ON COLUMN "intel_items"."fetched_at" IS '采集时间'; COMMENT ON COLUMN "intel_items"."published_at" IS '原始发布时间'; COMMENT ON COLUMN "intel_items"."created_at" IS '入库时间'`,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_b8e6eecc7c2a9d9b26f9ad8406" ON "intel_items" ("task_id") `,
    )
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_5fadb965dd5480c087ec7ab70d" ON "intel_items" ("content_hash") `,
    )
    await queryRunner.query(
      `CREATE TABLE "task_reviews" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "task_id" uuid NOT NULL, "round" integer NOT NULL, "decision" character varying(16) NOT NULL, "comments" text NOT NULL DEFAULT '', "issues" jsonb NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_0e1b45486945f89aee4136b318f" PRIMARY KEY ("id")); COMMENT ON COLUMN "task_reviews"."task_id" IS '所属任务 id'; COMMENT ON COLUMN "task_reviews"."round" IS '被审核的制作轮次'; COMMENT ON COLUMN "task_reviews"."decision" IS '审核结论：approved 通过，rejected 打回'; COMMENT ON COLUMN "task_reviews"."comments" IS '审核意见'; COMMENT ON COLUMN "task_reviews"."issues" IS '打回时的问题列表'; COMMENT ON COLUMN "task_reviews"."created_at" IS '提交时间'`,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_441a093c70757204d15557e863" ON "task_reviews" ("task_id") `,
    )
    await queryRunner.query(
      `CREATE TABLE "knowledge_versions" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "entry_id" uuid NOT NULL, "version" integer NOT NULL, "content" text NOT NULL, "source_url" text, "metadata" jsonb, "embedding" vector(1536) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_32295a31760a614ec5fc4bddc5d" UNIQUE ("entry_id", "version"), CONSTRAINT "PK_eff8c5b812e926b4e6bdc775aa8" PRIMARY KEY ("id")); COMMENT ON COLUMN "knowledge_versions"."entry_id" IS '所属知识条目 id'; COMMENT ON COLUMN "knowledge_versions"."version" IS '版本号，从 1 开始递增'; COMMENT ON COLUMN "knowledge_versions"."content" IS '正文'; COMMENT ON COLUMN "knowledge_versions"."source_url" IS '来源地址'; COMMENT ON COLUMN "knowledge_versions"."metadata" IS '元数据：资料的溯源信息，或作品的任务、引用与审核信息'; COMMENT ON COLUMN "knowledge_versions"."embedding" IS '正文向量，用于语义检索'; COMMENT ON COLUMN "knowledge_versions"."created_at" IS '创建时间'`,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_38745f60fa133de872e18176c4" ON "knowledge_versions" ("entry_id") `,
    )
    // 与实体上 synchronize: false 的索引同名，余弦距离与检索 SQL 中的 <=> 运算符对应
    await queryRunner.query(
      `CREATE INDEX "IDX_knowledge_versions_embedding_hnsw" ON "knowledge_versions" USING hnsw ("embedding" vector_cosine_ops)`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_knowledge_versions_embedding_hnsw"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_38745f60fa133de872e18176c4"`)
    await queryRunner.query(`DROP TABLE "knowledge_versions"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_441a093c70757204d15557e863"`)
    await queryRunner.query(`DROP TABLE "task_reviews"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_5fadb965dd5480c087ec7ab70d"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_b8e6eecc7c2a9d9b26f9ad8406"`)
    await queryRunner.query(`DROP TABLE "intel_items"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_3bf1b170041371e2db11d32f73"`)
    await queryRunner.query(`DROP TABLE "knowledge_entries"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_6086c8dafbae729a930c04d865"`)
    await queryRunner.query(`DROP TABLE "tasks"`)
  }
}
