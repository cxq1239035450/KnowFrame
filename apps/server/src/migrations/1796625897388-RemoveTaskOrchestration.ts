/**
 * @file 删除任务编排迁移
 * @description 删除已下线的任务编排相关结构：tasks、task_reviews 两张表，以及情报采集批次与情报资料上的 task_id 列和索引；同步更新采集触发方式与来源类型的列注释。列与注释部分由 migration:generate 生成，删表部分手写（实体已删除，TypeORM 不会生成删表语句）。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class RemoveTaskOrchestration1796625897388 implements MigrationInterface {
  name = 'RemoveTaskOrchestration1796625897388'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_6af3bb1e0378af14870dca83b7"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_b8e6eecc7c2a9d9b26f9ad8406"`)
    await queryRunner.query(`ALTER TABLE "intel_collections" DROP COLUMN "task_id"`)
    await queryRunner.query(`ALTER TABLE "intel_items" DROP COLUMN "task_id"`)
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."trigger" IS '触发方式：manual 手动，schedule 每日定时'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."source_types" IS '采集的来源类型：热点资讯只采集 industry，爆款内容为空'`,
    )
    await queryRunner.query(`DROP INDEX "public"."IDX_441a093c70757204d15557e863"`)
    await queryRunner.query(`DROP TABLE "task_reviews"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_6086c8dafbae729a930c04d865"`)
    await queryRunner.query(`DROP TABLE "tasks"`)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "tasks" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "title" character varying(200) NOT NULL, "requirement" text NOT NULL, "keywords" jsonb NOT NULL, "status" character varying(32) NOT NULL, "plan" jsonb NOT NULL, "deliverable" jsonb, "rework_round" integer NOT NULL DEFAULT '0', "failure_reason" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_8d12ff38fcc62aaba2cab748772" PRIMARY KEY ("id")); COMMENT ON COLUMN "tasks"."title" IS '任务标题'; COMMENT ON COLUMN "tasks"."requirement" IS '需求描述'; COMMENT ON COLUMN "tasks"."keywords" IS '采集关键词'; COMMENT ON COLUMN "tasks"."status" IS '任务状态，见 TaskStatus'; COMMENT ON COLUMN "tasks"."plan" IS '执行计划'; COMMENT ON COLUMN "tasks"."deliverable" IS '最近一轮的成片交付物'; COMMENT ON COLUMN "tasks"."rework_round" IS '已返工轮数，首轮制作为 0'; COMMENT ON COLUMN "tasks"."failure_reason" IS '失败或转人工的原因'; COMMENT ON COLUMN "tasks"."created_at" IS '创建时间'; COMMENT ON COLUMN "tasks"."updated_at" IS '更新时间'`,
    )
    await queryRunner.query(`CREATE INDEX "IDX_6086c8dafbae729a930c04d865" ON "tasks" ("status") `)
    await queryRunner.query(
      `CREATE TABLE "task_reviews" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "task_id" uuid NOT NULL, "round" integer NOT NULL, "decision" character varying(16) NOT NULL, "comments" text NOT NULL DEFAULT '', "issues" jsonb NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_0e1b45486945f89aee4136b318f" PRIMARY KEY ("id")); COMMENT ON COLUMN "task_reviews"."task_id" IS '所属任务 id'; COMMENT ON COLUMN "task_reviews"."round" IS '被审核的制作轮次'; COMMENT ON COLUMN "task_reviews"."decision" IS '审核结论：approved 通过，rejected 打回'; COMMENT ON COLUMN "task_reviews"."comments" IS '审核意见'; COMMENT ON COLUMN "task_reviews"."issues" IS '打回时的问题列表'; COMMENT ON COLUMN "task_reviews"."created_at" IS '提交时间'`,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_441a093c70757204d15557e863" ON "task_reviews" ("task_id") `,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."source_types" IS '采集的来源类型（爆款内容为空）'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "intel_collections"."trigger" IS '触发方式：manual 手动，schedule 每日定时，task 任务编排'`,
    )
    await queryRunner.query(`ALTER TABLE "intel_items" ADD "task_id" uuid`)
    await queryRunner.query(`ALTER TABLE "intel_collections" ADD "task_id" uuid`)
    await queryRunner.query(
      `CREATE INDEX "IDX_b8e6eecc7c2a9d9b26f9ad8406" ON "intel_items" ("task_id") `,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_6af3bb1e0378af14870dca83b7" ON "intel_collections" ("task_id") `,
    )
  }
}
