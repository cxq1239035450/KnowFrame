/**
 * @file 爆款内容实体
 * @description 保存 Agent 按版位采集到的社媒爆款内容：关联的行业采集配置、平台与版位、市场与语言、链接、账号、时长、开场钩子、原帖 Hashtag 与中文内容标签、可选的播放与互动数据（页面上拿不到的为空，不允许估算）、评论样本与爆款原因、数据依据（打开页面核对或搜索结果摘录），以及首次与最近一次采集到它的批次和时间。url_key（平台 + 归一化链接的 sha256）在企业内唯一，同一内容再次采集到时只更新数据。
 */
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  type ValueTransformer,
} from 'typeorm'
import type {
  OutputLanguage,
  PublishMarket,
  SocialPlacement,
  SocialPlatform,
  SocialVideoSource,
} from '@knowframe/shared'

/** pg 把 bigint 读成字符串，互动数据远小于 2^53，可以安全转为 number */
const BIGINT_TO_NUMBER: ValueTransformer = {
  to: (value: number | null | undefined) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
}

import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('intel_social_videos')
@Index(['workspaceId', 'urlKey'], { unique: true })
@Index(['placement', 'market'])
export class IntelSocialVideoEntity extends WorkspaceRow {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Index()
  @Column({
    type: 'uuid',
    nullable: true,
    comment: '首次采集时关联的行业采集配置 id，手动输入关键词采集为空',
  })
  topicId: string | null

  @Column({ type: 'varchar', length: 16, comment: '平台：tiktok、youtube、facebook、instagram' })
  platform: SocialPlatform

  @Column({ type: 'varchar', length: 32, comment: '版位，见 SocialPlacement' })
  placement: SocialPlacement

  @Column({ type: 'varchar', length: 16, default: 'global', comment: '目标市场，见 PublishMarket' })
  market: PublishMarket

  @Column({
    type: 'varchar',
    length: 16,
    nullable: true,
    comment: '内容语言，见 OutputLanguage；为空表示不限',
  })
  language: OutputLanguage | null

  @Column({ type: 'text', comment: '内容链接（已去掉跟踪参数）' })
  url: string

  @Column({ type: 'varchar', length: 64, comment: '平台 + 归一化链接的 sha256，用于去重' })
  urlKey: string

  @Column({ type: 'varchar', length: 200, comment: '发布账号名称' })
  accountName: string

  @Column({ type: 'text', nullable: true, comment: '发布账号链接' })
  accountUrl: string | null

  @Column({ type: 'varchar', length: 500, comment: '标题' })
  title: string

  @Column({ type: 'text', default: '', comment: '文案或简介' })
  description: string

  @Column({ type: 'timestamptz', nullable: true, comment: '原始发布时间' })
  publishedAt: Date | null

  @Column({ type: 'int', nullable: true, comment: '时长（秒），图文帖或拿不到时为空' })
  durationSec: number | null

  @Column({ type: 'text', default: '', comment: '开场钩子摘要' })
  hookSummary: string

  @Column({ type: 'jsonb', default: [], comment: '原帖使用的 Hashtag' })
  hashtags: string[]

  @Column({ type: 'jsonb', default: [], comment: 'Agent 归纳的中文内容标签' })
  contentTags: string[]

  @Column({
    type: 'bigint',
    nullable: true,
    transformer: BIGINT_TO_NUMBER,
    comment: '播放量，页面上拿不到时为空',
  })
  views: number | null

  @Column({
    type: 'bigint',
    nullable: true,
    transformer: BIGINT_TO_NUMBER,
    comment: '点赞数，页面上拿不到时为空',
  })
  likes: number | null

  @Column({
    type: 'bigint',
    nullable: true,
    transformer: BIGINT_TO_NUMBER,
    comment: '评论数，页面上拿不到时为空',
  })
  comments: number | null

  @Column({
    type: 'bigint',
    nullable: true,
    transformer: BIGINT_TO_NUMBER,
    comment: '分享数，页面上拿不到时为空',
  })
  shares: number | null

  @Column({ type: 'jsonb', default: [], comment: '从页面摘录的评论样本' })
  sampleComments: string[]

  @Column({ type: 'text', default: '', comment: 'Agent 对内容为什么爆的判断' })
  popularityReason: string

  @Column({
    type: 'varchar',
    length: 16,
    default: 'search',
    comment: '数据依据：page 打开页面核对，search 搜索结果中的页面摘录',
  })
  dataSource: SocialVideoSource

  @Column({ type: 'uuid', comment: '首次采集到该内容的采集批次 id' })
  firstCollectionId: string

  @Column({ type: 'uuid', comment: '最近一次采集到该内容的采集批次 id' })
  lastCollectionId: string

  @Column({ type: 'timestamptz', comment: '首次采集时间' })
  firstSeenAt: Date

  @Column({ type: 'timestamptz', comment: '最近一次采集时间' })
  lastSeenAt: Date

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
