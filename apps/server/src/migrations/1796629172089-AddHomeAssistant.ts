/**
 * @file 新增首页助手会话与消息表
 * @description 创建 assistant_conversations（会话，按最近消息时间倒序）与 assistant_messages（问题与 Agent 回答，回答经 assistant 队列异步写入，删除会话时级联删除）。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddHomeAssistant1796629172089 implements MigrationInterface {
  name = 'AddHomeAssistant1796629172089'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "assistant_conversations" ("id" uuid NOT NULL, "title" character varying(80) NOT NULL, "last_message_at" TIMESTAMP WITH TIME ZONE NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_ba3c0e4c991d8449c4c80dcc866" PRIMARY KEY ("id")); COMMENT ON COLUMN "assistant_conversations"."id" IS '会话 id'; COMMENT ON COLUMN "assistant_conversations"."title" IS '会话标题，取第一条消息'; COMMENT ON COLUMN "assistant_conversations"."last_message_at" IS '最近一条消息的时间，会话列表按它倒序'; COMMENT ON COLUMN "assistant_conversations"."created_at" IS '创建时间'; COMMENT ON COLUMN "assistant_conversations"."updated_at" IS '更新时间'`,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_4070f3bcfae171a8f00be83a98" ON "assistant_conversations" ("last_message_at") `,
    )
    await queryRunner.query(
      `CREATE TABLE "assistant_messages" ("id" uuid NOT NULL, "conversation_id" uuid NOT NULL, "role" character varying(16) NOT NULL, "content" text NOT NULL, "status" character varying(16) NOT NULL, "error" text, "engine" character varying(64), "actions" jsonb NOT NULL DEFAULT '[]', "time_zone" character varying(64) NOT NULL, "attempt" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_2e3cd3325f853089044baca6b77" PRIMARY KEY ("id")); COMMENT ON COLUMN "assistant_messages"."id" IS '消息 id'; COMMENT ON COLUMN "assistant_messages"."conversation_id" IS '所属会话 id'; COMMENT ON COLUMN "assistant_messages"."role" IS '角色，见 AssistantMessageRole'; COMMENT ON COLUMN "assistant_messages"."content" IS '用户的问题或 Agent 的回答；回答完成前为空字符串'; COMMENT ON COLUMN "assistant_messages"."status" IS '状态，见 AssistantMessageStatus'; COMMENT ON COLUMN "assistant_messages"."error" IS '最近一次回答失败的原因'; COMMENT ON COLUMN "assistant_messages"."engine" IS '完成回答的 Agent 引擎'; COMMENT ON COLUMN "assistant_messages"."actions" IS 'Agent 回答附带的建议操作'; COMMENT ON COLUMN "assistant_messages"."time_zone" IS '提问时用户的时区（IANA 名称），Agent 按它理解“今天”“近 7 天”'; COMMENT ON COLUMN "assistant_messages"."attempt" IS '已提交回答的次数，用于生成幂等 jobId'; COMMENT ON COLUMN "assistant_messages"."created_at" IS '创建时间'; COMMENT ON COLUMN "assistant_messages"."updated_at" IS '更新时间'`,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_a6078baa573bf82a3c6ebe7769" ON "assistant_messages" ("conversation_id", "created_at") `,
    )
    await queryRunner.query(
      `ALTER TABLE "assistant_messages" ADD CONSTRAINT "FK_97b4ef2a5d2a5dd3873486a5dad" FOREIGN KEY ("conversation_id") REFERENCES "assistant_conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "assistant_messages" DROP CONSTRAINT "FK_97b4ef2a5d2a5dd3873486a5dad"`,
    )
    await queryRunner.query(`DROP INDEX "public"."IDX_a6078baa573bf82a3c6ebe7769"`)
    await queryRunner.query(`DROP TABLE "assistant_messages"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_4070f3bcfae171a8f00be83a98"`)
    await queryRunner.query(`DROP TABLE "assistant_conversations"`)
  }
}
