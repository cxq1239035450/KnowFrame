/**
 * @file 视频发布数据快照实体
 * @description 每次同步发布数据时记录一条累计数据快照，用于绘制单条发布的播放与互动趋势；发布记录删除时级联删除。
 */
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm'
import type { VideoPublicationMetrics } from '@knowframe/shared'
import { VideoPublicationEntity } from './video-publication.entity'

import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('video_publication_snapshots')
@Index(['publicationId', 'capturedAt'])
export class VideoPublicationSnapshotEntity extends WorkspaceRow {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ type: 'uuid', comment: '发布记录 id' })
  publicationId: string

  @ManyToOne(() => VideoPublicationEntity, { onDelete: 'CASCADE' })
  @JoinColumn()
  publication?: Relation<VideoPublicationEntity>

  @Column({ type: 'timestamptz', comment: '同步时间' })
  capturedAt: Date

  @Column({ type: 'jsonb', comment: '同步到的累计视频数据' })
  metrics: VideoPublicationMetrics
}
