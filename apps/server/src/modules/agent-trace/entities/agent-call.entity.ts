/**
 * @file Agent 逻辑调用实体
 * @description 企业内按能力与幂等键摘要归并，按进入接入层的顺序保留每次尝试，不存请求或响应原文。
 */
import { Column, Entity, Index, PrimaryColumn, Unique } from 'typeorm'
import type { AgentCallAttempt, AgentOperation } from '@knowframe/shared'
import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('agent_calls')
@Unique(['workspaceId', 'operation', 'keyHash'])
@Unique(['workspaceId', 'id'])
@Index(['workspaceId', 'subjectId', 'operation'])
@Index(['workspaceId', 'updatedAt', 'id'])
export class AgentCallEntity extends WorkspaceRow {
  @PrimaryColumn('uuid', { comment: '逻辑调用 ID' })
  id!: string

  @Column({ type: 'varchar', length: 64, comment: '接入能力名称' })
  operation!: AgentOperation

  @Column({ type: 'varchar', length: 64, comment: '幂等键摘要' })
  keyHash!: string

  @Column({ type: 'uuid', nullable: true, comment: '业务对象 ID，无法确定时留空' })
  subjectId!: string | null

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '同能力上级调用的幂等键摘要' })
  parentKeyHash!: string | null

  @Column({ type: 'jsonb', comment: '按序追加的脱敏尝试，末次尝试决定展示状态' })
  attempts!: AgentCallAttempt[]

  @Column({ type: 'timestamptz', default: () => 'now()', comment: '最近一次执行变更时间' })
  updatedAt!: Date
}
