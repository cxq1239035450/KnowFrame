/**
 * @file 知识版本实体
 * @description 知识条目的版本表；每次更新新增一行，不覆盖历史版本。向量索引（HNSW）在迁移中手写创建。
 */
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, Unique } from 'typeorm'
import { EMBEDDING_DIMENSIONS } from '../knowledge.constants'

import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('knowledge_versions')
@Unique(['entryId', 'version'])
// HNSW 向量索引由迁移手写创建，synchronize: false 让 migration:generate 不去删除或重建它
@Index('IDX_knowledge_versions_embedding_hnsw', { synchronize: false })
export class KnowledgeVersionEntity extends WorkspaceRow {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Index()
  @Column({ type: 'uuid', comment: '所属知识条目 id' })
  entryId: string

  @Column({ type: 'int', comment: '版本号，从 1 开始递增' })
  version: number

  @Column({ type: 'text', comment: '正文' })
  content: string

  @Column({ type: 'text', nullable: true, comment: '来源地址' })
  sourceUrl: string | null

  @Column({
    type: 'jsonb',
    nullable: true,
    comment: '元数据：资料的溯源信息，或作品的任务、引用与审核信息',
  })
  metadata: Record<string, unknown> | null

  @Column({
    type: 'vector',
    length: EMBEDDING_DIMENSIONS,
    select: false,
    comment: '正文向量，用于语义检索',
  })
  embedding: number[]

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date
}
