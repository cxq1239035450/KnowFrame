/**
 * @file 视频参考图实体
 * @description 生成任务下人工上传的首帧图（每个任务最多一条，再次上传替换）与参考图（数量有上限）；渲染时首帧图只用于第一段，参考图与三视图设定图一起交给视频模型。删除或替换只删除这里的记录，存储中的图片保留，供已提交镜头的请求快照恢复时读取。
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
import type { VideoReferenceRole } from '@knowframe/shared'
import { VideoGenerationEntity } from './video-generation.entity'

import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('video_reference_images')
@Index(['generationId', 'createdAt'])
export class VideoReferenceImageEntity extends WorkspaceRow {
  /** 由服务端在入库前生成，图片的存储 key 需要用到它 */
  @PrimaryColumn({ type: 'uuid', comment: '参考图 id' })
  id: string

  @Column({ type: 'uuid', comment: '所属生成任务 id' })
  generationId: string

  @ManyToOne(() => VideoGenerationEntity, { onDelete: 'CASCADE' })
  @JoinColumn()
  generation?: Relation<VideoGenerationEntity>

  @Column({ type: 'varchar', length: 16, comment: '用途，见 VideoReferenceRole' })
  role: VideoReferenceRole

  @Column({ type: 'varchar', length: 300, comment: '图片的存储 key' })
  storageKey: string

  @Column({ type: 'varchar', length: 32, comment: '图片的 MIME 类型' })
  contentType: string

  @Column({ type: 'varchar', length: 64, comment: '图片内容的 sha256' })
  sha256: string

  @CreateDateColumn({ type: 'timestamptz', comment: '上传时间' })
  createdAt: Date
}
