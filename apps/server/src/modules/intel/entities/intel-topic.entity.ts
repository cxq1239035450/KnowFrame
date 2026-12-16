/**
 * @file 行业采集配置实体
 * @description 一个垂直行业的采集配置：名称、检索关键词、Hashtag、要采集的版位、目标市场与内容语言，爆款内容自动拆解时分析的补充维度，爆款内容采集默认使用的检索策略，以及定时设置（频率、每天的执行时刻、每周执行日、定时采集的内容）；name_key（规范化后的小写名称）在企业内未删除的配置中唯一，保证名称不区分大小写不重复。停用或仅手动的配置不参与定时采集；删除为软删除（deleted_at），TypeORM 默认查询自动排除，历史批次、内容与画像仍能按 id 找到原名称，删除后可以同名重建。
 */
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm'
import type {
  IntelScheduleFrequency,
  OutputLanguage,
  PublishMarket,
  SocialPlacement,
  SocialSearchStrategy,
  VideoAnalysisAspect,
} from '@knowframe/shared'

import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('intel_topics')
@Index(['workspaceId', 'nameKey'], { unique: true, where: '"deleted_at" IS NULL' })
export class IntelTopicEntity extends WorkspaceRow {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ type: 'varchar', length: 100, comment: '名称' })
  name: string

  @Column({ type: 'varchar', length: 100, comment: '规范化并转小写的名称，用于不区分大小写去重' })
  nameKey: string

  @Column({ type: 'jsonb', default: [], comment: '热点资讯与爆款内容的检索关键词' })
  keywords: string[]

  @Column({ type: 'jsonb', default: [], comment: '规范化后的 Hashtag，形如 #skincare' })
  hashtags: string[]

  @Column({ type: 'jsonb', default: [], comment: '要采集的爆款内容版位' })
  placements: SocialPlacement[]

  @Column({ type: 'varchar', length: 16, default: 'global', comment: '目标市场，见 PublishMarket' })
  market: PublishMarket

  @Column({
    type: 'varchar',
    length: 16,
    nullable: true,
    comment: '内容语言，见 OutputLanguage；为空表示不限',
  })
  language: OutputLanguage | null

  @Column({
    type: 'jsonb',
    default: () => `'["audiovisual","pacing","performer","virality"]'`,
    comment: '爆款内容自动拆解时分析的补充维度（剧本、运镜、产品总是分析）',
  })
  analysisAspects: VideoAnalysisAspect[]

  @Column({
    type: 'jsonb',
    default: () => `'["exclude-seen","rotate-angles","profile-terms"]'`,
    comment: '爆款内容采集默认使用的检索策略，见 SocialSearchStrategy',
  })
  searchStrategies: SocialSearchStrategy[]

  @Column({ type: 'boolean', default: true, comment: '是否启用；停用的配置不参与定时采集' })
  enabled: boolean

  @Column({
    type: 'varchar',
    length: 16,
    default: 'daily',
    comment: '定时频率，见 IntelScheduleFrequency；manual 表示只手动采集',
  })
  scheduleFrequency: IntelScheduleFrequency

  @Column({
    type: 'jsonb',
    default: () => `'["08:00"]'`,
    comment: '每天的执行时刻（HH:mm，按 INTEL_SCHEDULE_TZ），升序',
  })
  scheduleTimes: string[]

  @Column({
    type: 'jsonb',
    default: () => `'[1]'`,
    comment: '每周执行日（ISO 星期，1 为周一），只在每周频率下使用',
  })
  scheduleWeekdays: number[]

  @Column({ type: 'boolean', default: true, comment: '定时采集是否采热点资讯' })
  collectNews: boolean

  @Column({ type: 'boolean', default: true, comment: '定时采集是否采爆款内容' })
  collectSocial: boolean

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date

  @DeleteDateColumn({
    type: 'timestamptz',
    nullable: true,
    comment: '删除时间；为空表示未删除，删除后不再出现在列表与定时采集中',
  })
  deletedAt: Date | null
}
