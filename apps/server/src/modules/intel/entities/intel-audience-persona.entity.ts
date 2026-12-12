/**
 * @file 用户画像实体
 * @description 保存 Agent 根据爆款内容的评论与互动推断的分版位用户画像：每个企业按行业采集配置 × 版位 × 市场 × 语言分版本保存（topic_key、language_key 把空值替换为固定占位，使唯一索引对空值生效），记录状态、画像内容、执行引擎、依据的内容数与提交入库审批后的候选 id。由采集批次触发时 (collection_id, placement) 唯一，保证批次校验重试不会重复生成。
 */
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm'
import type {
  AudiencePersonaProfile,
  AudiencePersonaStatus,
  OutputLanguage,
  PublishMarket,
  SocialPlacement,
  SocialPlatform,
} from '@knowframe/shared'

import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('intel_audience_personas')
@Index(['workspaceId', 'placement', 'market', 'languageKey', 'topicKey', 'version'], {
  unique: true,
})
@Index(['collectionId', 'placement'], {
  unique: true,
  where: '"collection_id" IS NOT NULL',
})
export class IntelAudiencePersonaEntity extends WorkspaceRow {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ type: 'uuid', nullable: true, comment: '行业采集配置 id，通用画像为空' })
  topicId: string | null

  @Column({
    type: 'varchar',
    length: 36,
    comment: '行业采集配置 id，通用画像为 general；用于唯一索引',
  })
  topicKey: string

  @Column({ type: 'varchar', length: 32, comment: '版位，见 SocialPlacement' })
  placement: SocialPlacement

  @Column({
    type: 'varchar',
    length: 16,
    comment: '版位所属平台：tiktok、youtube、facebook、instagram',
  })
  platform: SocialPlatform

  @Column({ type: 'varchar', length: 16, comment: '目标市场，见 PublishMarket' })
  market: PublishMarket

  @Column({
    type: 'varchar',
    length: 16,
    nullable: true,
    comment: '内容语言，见 OutputLanguage；为空表示不限',
  })
  language: OutputLanguage | null

  @Column({ type: 'varchar', length: 16, comment: '内容语言，不限时为 any；用于唯一索引' })
  languageKey: string

  @Column({ type: 'int', comment: '版本号，同一配置 × 版位 × 市场 × 语言从 1 递增' })
  version: number

  @Column({
    type: 'varchar',
    length: 16,
    comment: '状态：generating 推断中，completed 已完成，failed 失败',
  })
  status: AudiencePersonaStatus

  @Column({ type: 'jsonb', nullable: true, comment: 'Agent 推断的画像内容' })
  profile: AudiencePersonaProfile | null

  @Column({ type: 'text', nullable: true, comment: '推断失败的原因' })
  error: string | null

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '完成推断的 Agent 引擎' })
  engine: string | null

  @Column({
    type: 'uuid',
    nullable: true,
    comment: '触发生成的爆款内容采集批次 id，手动重新生成为空',
  })
  collectionId: string | null

  @Column({ type: 'int', default: 0, comment: '作为依据提供给 Agent 的内容数' })
  videoCount: number

  @Column({ type: 'uuid', nullable: true, comment: '提交入库审批后生成的知识库候选 id' })
  candidateId: string | null

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
