/**
 * @file 素材图版本实体
 * @description 素材拓展一项需求的各个图片版本：v1 为首次生成（与需求绑定的参考图首次内容相同），之后每次“继续优化”在指定的基础版本上按修改说明生成一个新版本。版本图片单独存放，不占参考图名额；采用某个版本时由需求服务把该版本的文件写到需求绑定的参考图上。状态带条件更新推进，版本号用于幂等 jobId。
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
  UpdateDateColumn,
} from 'typeorm'
import type { VideoMaterialNeedStatus } from '@knowframe/shared'
import { WorkspaceRow } from '@common/workspace/workspace-row'
import { VideoGenerationEntity } from './video-generation.entity'
import { VideoMaterialNeedEntity } from './video-material-need.entity'

@Entity('video_material_versions')
@Index(['needId', 'version'], { unique: true })
export class VideoMaterialVersionEntity extends WorkspaceRow {
  @PrimaryColumn({ type: 'uuid', comment: '素材图版本 id' })
  id: string

  @Column({ type: 'uuid', comment: '所属生成任务 id' })
  generationId: string

  @ManyToOne(() => VideoGenerationEntity, { onDelete: 'CASCADE' })
  @JoinColumn()
  generation?: Relation<VideoGenerationEntity>

  @Column({ type: 'uuid', comment: '所属素材需求 id' })
  needId: string

  @ManyToOne(() => VideoMaterialNeedEntity, { onDelete: 'CASCADE' })
  @JoinColumn()
  need?: Relation<VideoMaterialNeedEntity>

  @Column({ type: 'int', comment: '版本号，从 1 开始；1 为首次生成' })
  version: number

  @Column({
    type: 'int',
    nullable: true,
    comment: '继续优化时作为基础的版本号（提交时采用的版本）；v1 为空',
  })
  baseVersion: number | null

  @Column({ type: 'text', nullable: true, comment: '继续优化的修改说明；v1 为空' })
  instruction: string | null

  @Column({ type: 'varchar', length: 16, comment: '状态，见 VideoMaterialNeedStatus' })
  status: VideoMaterialNeedStatus

  @Column({ type: 'varchar', length: 300, nullable: true, comment: '版本图片的存储 key' })
  storageKey: string | null

  @Column({ type: 'varchar', length: 32, nullable: true, comment: '版本图片的 MIME 类型' })
  contentType: string | null

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '版本图片内容的 sha256' })
  sha256: string | null

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '生成图片的 Agent 引擎' })
  engine: string | null

  @Column({ type: 'text', nullable: true, comment: '生成失败的原因' })
  error: string | null

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
