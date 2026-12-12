/**
 * @file 首页助手消息实体
 * @description 会话中的一条消息：用户的问题直接为 completed；Agent 的回答先以 running 占位，由 assistant 队列异步写入回答正文、跳转建议与工具调用轨迹（含 L2 待确认单）。attempt 每提交一次回答加 1，用于生成幂等 jobId 并识别过期的队列任务；toolCallsRevision 每次改写工具调用轨迹加 1，确认/取消待确认单时用作乐观锁，防止并发双击重复执行。
 */
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm'
import type {
  AssistantAction,
  AssistantMessageRole,
  AssistantMessageStatus,
  AssistantToolCall,
} from '@knowframe/shared'
import { AssistantConversationEntity } from './assistant-conversation.entity'

/** jsonb 中保存的工具调用记录；args 收窄为 JSON 值，TypeORM 的部分更新类型无法推导 unknown */
export type StoredAssistantToolCall = Omit<AssistantToolCall, 'args'> & {
  args: Record<string, object | string | number | boolean | null>
}

import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('assistant_messages')
@Index(['conversationId', 'createdAt'])
export class AssistantMessageEntity extends WorkspaceRow {
  @PrimaryColumn({ type: 'uuid', comment: '消息 id' })
  id: string

  @Column({ type: 'uuid', comment: '所属会话 id' })
  conversationId: string

  @ManyToOne(() => AssistantConversationEntity, { onDelete: 'CASCADE' })
  @JoinColumn()
  conversation?: Relation<AssistantConversationEntity>

  @Column({ type: 'varchar', length: 16, comment: '角色，见 AssistantMessageRole' })
  role: AssistantMessageRole

  @Column({ type: 'text', comment: '用户的问题或 Agent 的回答；回答完成前为空字符串' })
  content: string

  @Column({ type: 'varchar', length: 16, comment: '状态，见 AssistantMessageStatus' })
  status: AssistantMessageStatus

  @Column({ type: 'text', nullable: true, comment: '最近一次回答失败的原因' })
  error: string | null

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '完成回答的 Agent 引擎' })
  engine: string | null

  @Column({ type: 'jsonb', default: () => "'[]'", comment: 'Agent 回答附带的建议操作' })
  actions: AssistantAction[]

  @Column({
    type: 'jsonb',
    default: () => "'[]'",
    comment: '本轮对话的工具调用轨迹与待确认操作单',
  })
  toolCalls: StoredAssistantToolCall[]

  @Column({ type: 'int', default: 0, comment: '工具调用轨迹的修改次数，确认待确认单时用作乐观锁' })
  toolCallsRevision: number

  @Column({
    type: 'varchar',
    length: 64,
    comment: '提问时用户的时区（IANA 名称），Agent 按它理解“今天”“近 7 天”',
  })
  timeZone: string

  @Column({ type: 'int', default: 0, comment: '已提交回答的次数，用于生成幂等 jobId' })
  attempt: number

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
