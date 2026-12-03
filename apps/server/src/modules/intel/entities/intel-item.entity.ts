/**
 * @file 情报资料实体
 * @description 保存清洗后的情报资料及溯源信息；content_hash 唯一，用于跨任务去重。
 */
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm'
import type { IntelSourceType } from '@knowframe/shared'

@Entity('intel_items')
export class IntelItemEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Index()
  @Column({ type: 'uuid', nullable: true, comment: '首次采集到该资料的任务 id' })
  taskId: string | null

  @Column({ type: 'varchar', length: 500, comment: '标题' })
  title: string

  @Column({ type: 'text', comment: '清洗后的正文' })
  content: string

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64, comment: '归一化正文的 sha256，用于去重' })
  contentHash: string

  @Column({ type: 'varchar', length: 32, comment: '来源类型：industry 行业，competitor 竞品，reference 参考' })
  sourceType: IntelSourceType

  @Column({ type: 'text', comment: '来源地址' })
  sourceUrl: string

  @Column({ type: 'varchar', length: 200, comment: '来源名称' })
  sourceName: string

  @Column({ type: 'timestamptz', comment: '采集时间' })
  fetchedAt: Date

  @Column({ type: 'timestamptz', nullable: true, comment: '原始发布时间' })
  publishedAt: Date | null

  @CreateDateColumn({ type: 'timestamptz', comment: '入库时间' })
  createdAt: Date
}
