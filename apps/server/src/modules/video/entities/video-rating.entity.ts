/**
 * @file 成片评分实体
 * @description 评分人对成片的 5 维度评分（每项 1–5）、标签与评语；同一评分人对同一成片只保留一条，再次提交覆盖。成片删除时评分一并删除。
 */
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  Unique,
  UpdateDateColumn,
} from 'typeorm'
import { VideoRenderEntity } from './video-render.entity'

import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('video_ratings')
@Unique(['renderId', 'raterId'])
@Index(['renderId', 'createdAt'])
@Check('"score_hook" BETWEEN 1 AND 5')
@Check('"score_script" BETWEEN 1 AND 5')
@Check('"score_visual" BETWEEN 1 AND 5')
@Check('"score_audio" BETWEEN 1 AND 5')
@Check('"score_pacing" BETWEEN 1 AND 5')
export class VideoRatingEntity extends WorkspaceRow {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ type: 'uuid', comment: '被评分的成片 id' })
  renderId: string

  @ManyToOne(() => VideoRenderEntity, { onDelete: 'CASCADE' })
  @JoinColumn()
  render?: Relation<VideoRenderEntity>

  @Column({ type: 'varchar', length: 64, comment: '评分人 id' })
  raterId: string

  @Column({ type: 'smallint', comment: '开头吸引力（1–5）' })
  scoreHook: number

  @Column({ type: 'smallint', comment: '内容与脚本（1–5）' })
  scoreScript: number

  @Column({ type: 'smallint', comment: '画面与字幕（1–5）' })
  scoreVisual: number

  @Column({ type: 'smallint', comment: '配音与声音（1–5）' })
  scoreAudio: number

  @Column({ type: 'smallint', comment: '节奏与时长（1–5）' })
  scorePacing: number

  @Column({ type: 'jsonb', default: () => "'[]'", comment: '评价标签' })
  tags: string[]

  @Column({ type: 'text', nullable: true, comment: '补充评语' })
  comment: string | null

  @Index()
  @CreateDateColumn({ type: 'timestamptz', comment: '首次评分时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '最近一次修改时间' })
  updatedAt: Date
}
