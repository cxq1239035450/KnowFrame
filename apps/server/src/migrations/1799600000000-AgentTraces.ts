/**
 * @file Agent 调用与业务反馈迁移
 * @description 新建企业隔离的逻辑调用、执行尝试与业务反馈，复合外键限定反馈归属，回滚只删除本次新增对象。
 */
import type { MigrationInterface, QueryRunner } from 'typeorm'
import { workspaceViewSql } from '../common/workspace/workspace-view'

export class AgentTraces1799600000000 implements MigrationInterface {
  name = 'AgentTraces1799600000000'
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "agent_call_feedback" ("workspace_id" uuid DEFAULT kf_workspace.current_id() CHECK ("workspace_id" IS NOT NULL), "id" uuid NOT NULL, "call_id" uuid NOT NULL, "event_key_hash" character varying(64) NOT NULL, "kind" character varying(32) NOT NULL, "revision" integer, "artifact_id" uuid, "details" jsonb NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_f23fb53ba2ebbc813ce8ec69e80" UNIQUE ("workspace_id", "call_id", "event_key_hash"), CONSTRAINT "PK_e673c4d5d544cc9a4bc56728727" PRIMARY KEY ("id"));
    COMMENT ON COLUMN "agent_call_feedback"."workspace_id" IS '企业工作空间 ID，历史归属未确认时为空';
    COMMENT ON COLUMN "agent_call_feedback"."id" IS '反馈 ID';
    COMMENT ON COLUMN "agent_call_feedback"."call_id" IS '同企业逻辑调用 ID';
    COMMENT ON COLUMN "agent_call_feedback"."event_key_hash" IS '业务事件去重键摘要';
    COMMENT ON COLUMN "agent_call_feedback"."kind" IS '业务反馈类型';
    COMMENT ON COLUMN "agent_call_feedback"."revision" IS '反馈对应的草稿版本';
    COMMENT ON COLUMN "agent_call_feedback"."artifact_id" IS '业务产物 ID';
    COMMENT ON COLUMN "agent_call_feedback"."details" IS '脱敏反馈指标、评分及证据指纹';
    COMMENT ON COLUMN "agent_call_feedback"."created_at" IS '反馈写入时间'`)
    await queryRunner.query(
      `CREATE INDEX "IDX_ecd50b894e803311599024829b" ON "agent_call_feedback" ("workspace_id") `,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_ca0cf5500335571ed239044e08" ON "agent_call_feedback" ("workspace_id", "call_id", "kind", "revision") `,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_7870a2d71a9e3fda3fbd6b070a" ON "agent_call_feedback" ("workspace_id", "artifact_id", "kind") `,
    )
    await queryRunner.query(`CREATE TABLE "agent_calls" ("workspace_id" uuid DEFAULT kf_workspace.current_id() CHECK ("workspace_id" IS NOT NULL), "id" uuid NOT NULL, "operation" character varying(64) NOT NULL, "key_hash" character varying(64) NOT NULL, "subject_id" uuid, "parent_key_hash" character varying(64), "attempts" jsonb NOT NULL, "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_69f78c15c8f8af68c8b0b5a4d15" UNIQUE ("workspace_id", "id"), CONSTRAINT "UQ_04bddb02a3fb3d64f9573aa6acb" UNIQUE ("workspace_id", "operation", "key_hash"), CONSTRAINT "PK_5ce12556f90741263e038d10bb4" PRIMARY KEY ("id"));
    COMMENT ON COLUMN "agent_calls"."workspace_id" IS '企业工作空间 ID，历史归属未确认时为空';
    COMMENT ON COLUMN "agent_calls"."id" IS '逻辑调用 ID';
    COMMENT ON COLUMN "agent_calls"."operation" IS '接入能力名称';
    COMMENT ON COLUMN "agent_calls"."key_hash" IS '幂等键摘要';
    COMMENT ON COLUMN "agent_calls"."subject_id" IS '业务对象 ID，无法确定时留空';
    COMMENT ON COLUMN "agent_calls"."parent_key_hash" IS '同能力上级调用的幂等键摘要';
    COMMENT ON COLUMN "agent_calls"."attempts" IS '按序追加的脱敏尝试，末次尝试决定展示状态';
    COMMENT ON COLUMN "agent_calls"."updated_at" IS '最近一次执行变更时间'`)
    await queryRunner.query(
      `CREATE INDEX "IDX_bc332e49f1ab18966d873f1ff1" ON "agent_calls" ("workspace_id") `,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_dfe8c0f11a66029367a2adb015" ON "agent_calls" ("workspace_id", "updated_at", "id") `,
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_dd8f3e47cf0efe7218764d92c8" ON "agent_calls" ("workspace_id", "subject_id", "operation") `,
    )
    await queryRunner.query(
      `ALTER TABLE "agent_call_feedback" ADD CONSTRAINT "fk_agent_call_feedback_workspace" FOREIGN KEY ("workspace_id") REFERENCES "enterprise_profiles"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    )
    await queryRunner.query(
      `ALTER TABLE "agent_call_feedback" ADD CONSTRAINT "FK_3562e4af98df8b1516ae504ed6d" FOREIGN KEY ("workspace_id", "call_id") REFERENCES "agent_calls"("workspace_id","id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    )
    await queryRunner.query(
      `ALTER TABLE "agent_calls" ADD CONSTRAINT "fk_agent_calls_workspace" FOREIGN KEY ("workspace_id") REFERENCES "enterprise_profiles"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    )
    await queryRunner.query(workspaceViewSql('agent_calls', 'workspace_id'))
    await queryRunner.query(workspaceViewSql('agent_call_feedback', 'workspace_id'))
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP VIEW kf_workspace.agent_call_feedback')
    await queryRunner.query('DROP VIEW kf_workspace.agent_calls')
    await queryRunner.query('DROP TABLE "agent_call_feedback"')
    await queryRunner.query('DROP TABLE "agent_calls"')
  }
}
