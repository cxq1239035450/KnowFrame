/**
 * @file 知识条目实体
 * @description 知识条目的主表，记录类型、标题、分类、归属企业、幂等键与当前生效版本；正文与向量存放在版本表。
 */
import {
  Column,
  ForeignKey,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm'
import type { KnowledgeEntryKind } from '@knowframe/shared'

@Entity('knowledge_entries')
@Index(['profileId', 'sourceKey'], { unique: true })
export class KnowledgeEntryEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ type: 'varchar', length: 16, comment: '条目类型：source 外部资料，work 归档作品' })
  kind: KnowledgeEntryKind

  @Column({ type: 'varchar', length: 500, comment: '标题' })
  title: string

  @Column({ type: 'varchar', length: 100, nullable: true, comment: '分类' })
  category: string | null

  @Index('IDX_knowledge_entries_profile_id')
  @ForeignKey('enterprise_profiles', { onDelete: 'RESTRICT' })
  @Column({
    type: 'uuid',
    nullable: true,
    comment: '所属企业工作空间 ID，历史未归属内容不可见',
  })
  profileId: string | null

  @Column({
    type: 'varchar',
    length: 128,
    comment: '幂等键：资料为 intel:<内容哈希>，作品为 task:<任务 id>',
  })
  sourceKey: string

  @Column({ type: 'int', default: 1, comment: '当前生效的版本号' })
  currentVersion: number

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
