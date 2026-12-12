/**
 * @file 成片实体
 * @description 视频工作室中可评分的成片：由生成任务渲染或用户上传。上传的成片按内容 sha256 在企业内去重；生成任务渲染的成片只在同一生成任务内按 sha256 去重，不同任务渲染出相同字节时各自登记。文件本体保存在存储中。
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
} from 'typeorm'
import type { VideoRenderSource } from '@knowframe/shared'
import { VideoGenerationEntity } from './video-generation.entity'

import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('video_renders')
@Index('IDX_video_renders_uploaded_sha256', ['workspaceId', 'sha256'], {
  unique: true,
  where: `"source" = 'uploaded'`,
})
@Index('IDX_video_renders_generation_sha256', ['generationId', 'sha256'], {
  unique: true,
  where: `"source" = 'generated'`,
})
export class VideoRenderEntity extends WorkspaceRow {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({
    type: 'varchar',
    length: 16,
    comment: '来源：generated 生成任务渲染，uploaded 用户上传',
  })
  source: VideoRenderSource

  @Column({ type: 'uuid', nullable: true, comment: '渲染出该成片的生成任务 id' })
  generationId: string | null

  @ManyToOne(() => VideoGenerationEntity, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn()
  generation?: Relation<VideoGenerationEntity> | null

  @Column({ type: 'varchar', length: 120, nullable: true, comment: '标题' })
  title: string | null

  @Column({ type: 'varchar', length: 120, nullable: true, comment: '主题' })
  topic: string | null

  @Column({ type: 'varchar', length: 300, comment: '视频文件的存储 key' })
  storageKey: string

  @Column({ type: 'varchar', length: 64, comment: '视频文件的 MIME 类型' })
  contentType: string

  @Column({ type: 'int', comment: '视频文件字节数' })
  bytes: number

  @Index('IDX_video_renders_sha256')
  @Column({ type: 'varchar', length: 64, comment: '视频文件内容的 sha256，用于去重' })
  sha256: string

  @Column({ type: 'int', nullable: true, comment: '画面宽度（像素），上传的成片未知时为空' })
  width: number | null

  @Column({ type: 'int', nullable: true, comment: '画面高度（像素），上传的成片未知时为空' })
  height: number | null

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '渲染引擎，上传的成片为空' })
  renderEngine: string | null

  @Index()
  @CreateDateColumn({ type: 'timestamptz', comment: '登记时间' })
  createdAt: Date
}
