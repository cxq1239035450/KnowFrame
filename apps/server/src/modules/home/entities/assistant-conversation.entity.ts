/**
 * @file 首页助手会话实体
 * @description 首页 Agent 对话的一个会话：标题取第一条消息，会话列表按最近一条消息的时间倒序；删除会话时级联删除其中的消息。
 */
import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm'

import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('assistant_conversations')
export class AssistantConversationEntity extends WorkspaceRow {
  @PrimaryColumn({ type: 'uuid', comment: '会话 id' })
  id: string

  @Column({ type: 'varchar', length: 80, comment: '会话标题，取第一条消息' })
  title: string

  @Index()
  @Column({ type: 'timestamptz', comment: '最近一条消息的时间，会话列表按它倒序' })
  lastMessageAt: Date

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
