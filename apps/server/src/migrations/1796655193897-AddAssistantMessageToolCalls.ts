/**
 * @file 为助手消息新增工具调用轨迹字段
 * @description 在 assistant_messages 表添加 tool_calls（本轮对话的工具调用轨迹与 L2 待确认操作单）与 tool_calls_revision（轨迹修改次数，确认待确认单时用作乐观锁）列；旧消息默认空轨迹。
 */
import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddAssistantMessageToolCalls1796655193897 implements MigrationInterface {
  name = 'AddAssistantMessageToolCalls1796655193897'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "assistant_messages" ADD "tool_calls" jsonb NOT NULL DEFAULT '[]'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "assistant_messages"."tool_calls" IS '本轮对话的工具调用轨迹与待确认操作单'`,
    )
    await queryRunner.query(
      `ALTER TABLE "assistant_messages" ADD "tool_calls_revision" integer NOT NULL DEFAULT '0'`,
    )
    await queryRunner.query(
      `COMMENT ON COLUMN "assistant_messages"."tool_calls_revision" IS '工具调用轨迹的修改次数，确认待确认单时用作乐观锁'`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "assistant_messages" DROP COLUMN "tool_calls_revision"`)
    await queryRunner.query(`ALTER TABLE "assistant_messages" DROP COLUMN "tool_calls"`)
  }
}
