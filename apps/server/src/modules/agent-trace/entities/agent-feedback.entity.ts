/**
 * @file Agent 归因反馈实体
 * @description 每个业务事件在同一企业、同一逻辑调用下只记一次，以版本及产物定位后续反馈。
 */
import { Column, Entity, ForeignKey, Index, PrimaryColumn, Unique } from 'typeorm'
import type { AgentFeedback, AgentFeedbackKind } from '@knowframe/shared'
import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('agent_call_feedback')
@Unique(['workspaceId', 'callId', 'eventKeyHash'])
@ForeignKey('agent_calls', ['workspaceId', 'callId'], ['workspaceId', 'id'], {
  onDelete: 'CASCADE',
})
@Index(['workspaceId', 'artifactId', 'kind'])
@Index(['workspaceId', 'callId', 'kind', 'revision'])
export class AgentFeedbackEntity extends WorkspaceRow {
  @PrimaryColumn('uuid', { comment: '反馈 ID' })
  id!: string

  @Column({ type: 'uuid', comment: '同企业逻辑调用 ID' })
  callId!: string

  @Column({ type: 'varchar', length: 64, comment: '业务事件去重键摘要' })
  eventKeyHash!: string

  @Column({ type: 'varchar', length: 32, comment: '业务反馈类型' })
  kind!: AgentFeedbackKind

  @Column({ type: 'int', nullable: true, comment: '反馈对应的草稿版本' })
  revision!: number | null

  @Column({ type: 'uuid', nullable: true, comment: '业务产物 ID' })
  artifactId!: string | null

  @Column({ type: 'jsonb', comment: '脱敏反馈指标、评分及证据指纹' })
  details!: Pick<AgentFeedback, 'score' | 'metrics' | 'fingerprint'>

  @Column({ type: 'timestamptz', default: () => 'now()', comment: '反馈写入时间' })
  createdAt!: Date
}
