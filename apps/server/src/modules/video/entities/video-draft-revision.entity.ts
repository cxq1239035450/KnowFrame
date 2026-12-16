/**
 * @file 草稿历史版本实体
 * @description 生成任务草稿（脚本、分镜、提示词与镜头生成设置）的历史快照：每次草稿内容变化后按新的草稿版本号保存一行，用于查看、对比与恢复。(generation_id, revision) 唯一，写入时重复的版本号直接跳过；只保留最近若干个版本，快照只是辅助记录，不参与审核与生成。
 */
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm'
import type { VideoDraftSnapshot, VideoDraftSource } from '@knowframe/shared'
import { WorkspaceRow } from '@common/workspace/workspace-row'
import { VideoGenerationEntity } from './video-generation.entity'

@Entity('video_draft_revisions')
@Index(['generationId', 'revision'], { unique: true })
export class VideoDraftRevisionEntity extends WorkspaceRow {
  @PrimaryColumn({ type: 'uuid', comment: '草稿历史版本 id' })
  id: string

  @Column({ type: 'uuid', comment: '所属生成任务 id' })
  generationId: string

  @ManyToOne(() => VideoGenerationEntity, { onDelete: 'CASCADE' })
  @JoinColumn()
  generation?: Relation<VideoGenerationEntity>

  @Column({ type: 'int', comment: '草稿版本号，对应生成任务的 draft_revision' })
  revision: number

  @Column({ type: 'varchar', length: 16, comment: '版本来源，见 VideoDraftSource' })
  source: VideoDraftSource

  @Column({ type: 'varchar', length: 200, comment: '与上一个保存的版本相比的改动摘要' })
  summary: string

  @Column({
    type: 'jsonb',
    comment: '草稿快照：标题、脚本、分镜、提示词与镜头生成设置',
  })
  snapshot: VideoDraftSnapshot

  @CreateDateColumn({ type: 'timestamptz', comment: '版本保存时间' })
  createdAt: Date
}
