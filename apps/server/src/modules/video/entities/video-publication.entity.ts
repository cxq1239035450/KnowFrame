/**
 * @file 视频发布记录实体
 * @description 成片发布到一个社媒投放位置的记录：发布时使用的文案与 Hashtag、发布状态与失败原因、平台返回的视频 id 与链接，以及最近一次同步的数据。同一成片在同一投放位置只有一条记录（失败后在原记录上重新发布）；attempt 每提交一次发布加 1，用于生成幂等 jobId 并识别过期的队列任务。views 与 engagementRate 冗余自 metrics，供列表排序。
 */
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm'
import type {
  PublishMarket,
  PublishPlacement,
  PublishPlatform,
  VideoPublicationMetrics,
  VideoPublicationStatus,
} from '@knowframe/shared'
import { VideoRenderEntity } from './video-render.entity'

import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('video_publications')
@Index(['renderId', 'placement'], { unique: true })
export class VideoPublicationEntity extends WorkspaceRow {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ type: 'uuid', comment: '发布的成片 id' })
  renderId: string

  @ManyToOne(() => VideoRenderEntity, { onDelete: 'CASCADE' })
  @JoinColumn()
  render?: Relation<VideoRenderEntity>

  @Column({ type: 'uuid', nullable: true, comment: '成片对应的生成任务 id，上传的成片为空' })
  generationId: string | null

  @Column({ type: 'varchar', length: 120, nullable: true, comment: '发布标题，取自成片标题' })
  title: string | null

  @Column({ type: 'varchar', length: 16, comment: '发布平台，见 PublishPlatform' })
  platform: PublishPlatform

  @Column({ type: 'varchar', length: 32, comment: '投放位置，见 PublishPlacement' })
  placement: PublishPlacement

  @Column({ type: 'varchar', length: 16, comment: '目标市场，见 PublishMarket' })
  market: PublishMarket

  @Column({ type: 'text', comment: '发布时填写的视频描述' })
  caption: string

  @Column({ type: 'jsonb', default: () => "'[]'", comment: '发布时附带的 Hashtag' })
  hashtags: string[]

  @Column({ type: 'int', nullable: true, comment: '视频时长（秒），未知为空' })
  durationSec: number | null

  @Index()
  @Column({ type: 'varchar', length: 16, comment: '发布状态，见 VideoPublicationStatus' })
  status: VideoPublicationStatus

  @Column({ type: 'text', nullable: true, comment: '最近一次发布失败的原因' })
  error: string | null

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '完成发布的适配器' })
  publisherEngine: string | null

  @Column({ type: 'varchar', length: 128, nullable: true, comment: '平台上的视频 id' })
  externalId: string | null

  @Column({ type: 'varchar', length: 2000, nullable: true, comment: '平台上的视频链接' })
  externalUrl: string | null

  @Column({ type: 'timestamptz', nullable: true, comment: '发布成功的时间' })
  publishedAt: Date | null

  @Column({ type: 'jsonb', nullable: true, comment: '最近一次同步到的视频数据' })
  metrics: VideoPublicationMetrics | null

  @Column({ type: 'int', default: 0, comment: '最近一次同步的播放量，用于排序' })
  views: number

  @Column({ type: 'double precision', default: 0, comment: '最近一次同步的互动率，用于排序' })
  engagementRate: number

  @Column({ type: 'timestamptz', nullable: true, comment: '最近一次同步数据的时间' })
  metricsUpdatedAt: Date | null

  @Column({ type: 'int', default: 0, comment: '已提交的发布次数，用于生成幂等 jobId' })
  attempt: number

  @Index()
  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
