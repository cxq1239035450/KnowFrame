/**
 * @file 情报资料实体
 * @description 保存清洗后的情报资料及溯源信息（含目标市场、语言与关联的行业采集配置），记录首次采集到它的采集批次；content_hash 在企业内唯一，用于跨批次去重。
 */
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm'
import type { IntelSourceType, OutputLanguage, PublishMarket } from '@knowframe/shared'

import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('intel_items')
@Index(['workspaceId', 'contentHash'], { unique: true })
export class IntelItemEntity extends WorkspaceRow {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Index()
  @Column({ type: 'uuid', nullable: true, comment: '首次采集到该资料的采集批次 id' })
  collectionId: string | null

  @Index()
  @Column({ type: 'uuid', nullable: true, comment: '采集时关联的行业采集配置 id' })
  topicId: string | null

  @Column({ type: 'varchar', length: 16, default: 'global', comment: '目标市场，见 PublishMarket' })
  market: PublishMarket

  @Column({
    type: 'varchar',
    length: 16,
    nullable: true,
    comment: '资料语言，见 OutputLanguage；为空表示未限定',
  })
  language: OutputLanguage | null

  @Column({ type: 'varchar', length: 500, comment: '标题' })
  title: string

  @Column({ type: 'text', comment: '清洗后的正文' })
  content: string

  @Column({ type: 'varchar', length: 64, comment: '归一化正文的 sha256，用于去重' })
  contentHash: string

  @Column({
    type: 'varchar',
    length: 32,
    comment: '来源类型：industry 行业，competitor 竞品，reference 参考',
  })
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
