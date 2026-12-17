/**
 * @file 首页助手会话实体
 * @description Agent 对话的一个会话：首页会话（global）、某个视频生成任务的创作助手会话（同一企业的同一任务只有一个），或新建脚本会话（video_brief，保存脚本要点，任务创建后转为该任务的创作助手会话），标题取第一条消息（创作助手会话取任务标题），会话列表按最近一条消息的时间倒序；删除会话时级联删除其中的消息。
 */
import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm'
import { AssistantConversationScope, type VideoBriefState } from '@knowframe/shared'

import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('assistant_conversations')
@Index('IDX_assistant_conversations_scope', ['workspaceId', 'scopeKind', 'scopeId'], {
  unique: true,
  where: '"scope_id" IS NOT NULL',
})
export class AssistantConversationEntity extends WorkspaceRow {
  @PrimaryColumn({ type: 'uuid', comment: '会话 id' })
  id: string

  @Column({ type: 'varchar', length: 80, comment: '会话标题，取第一条消息' })
  title: string

  @Column({
    type: 'varchar',
    length: 32,
    default: AssistantConversationScope.GLOBAL,
    comment:
      '会话作用范围，见 AssistantConversationScope：global 首页会话，video_generation 视频生成任务的创作助手会话',
  })
  scopeKind: AssistantConversationScope

  @Column({
    type: 'uuid',
    nullable: true,
    comment: '作用范围对应的对象 id，如视频生成任务 id；首页会话为空',
  })
  scopeId: string | null

  @Column({
    type: 'jsonb',
    nullable: true,
    comment:
      '新建脚本会话的脚本要点（字段值、来源、创意方向与是否已附图片）；其他作用范围为空，转为任务会话后保留原值',
  })
  brief?: VideoBriefState | null

  @Index()
  @Column({ type: 'timestamptz', comment: '最近一条消息的时间，会话列表按它倒序' })
  lastMessageAt: Date

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
