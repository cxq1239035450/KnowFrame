/**
 * @file 视频参考图实体
 * @description 生成任务下人工上传、从素材库添加或由素材拓展 AI 生成的首帧图（每个任务最多一条，再次上传替换）与参考图（数量有上限）；渲染时首帧图只用于第一段，参考图与三视图设定图一起交给视频模型。每张图有任务内递增、删除后不复用的序号，创作助手据此生成图片别名。删除或替换只删除这里的记录，存储中的图片保留，供已提交镜头的请求快照恢复时读取。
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
import type { VideoReferenceOrigin, VideoReferenceRole } from '@knowframe/shared'
import { VideoGenerationEntity } from './video-generation.entity'

import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('video_reference_images')
@Index(['generationId', 'createdAt'])
@Index('IDX_video_reference_images_generation_seq', ['generationId', 'seq'], { unique: true })
export class VideoReferenceImageEntity extends WorkspaceRow {
  /** 由服务端在入库前生成，图片的存储 key 需要用到它 */
  @PrimaryColumn({ type: 'uuid', comment: '参考图 id' })
  id: string

  @Column({ type: 'uuid', comment: '所属生成任务 id' })
  generationId: string

  /** 由数据库插入前触发器从 video_generations.image_seq 取号 */
  @Column({
    type: 'int',
    insert: false,
    update: false,
    comment: '任务内的图片序号，从 1 递增且删除后不复用；创作助手据此生成 R{seq} / M{seq} 别名',
  })
  seq: number

  @ManyToOne(() => VideoGenerationEntity, { onDelete: 'CASCADE' })
  @JoinColumn()
  generation?: Relation<VideoGenerationEntity>

  @Column({ type: 'varchar', length: 16, comment: '用途，见 VideoReferenceRole' })
  role: VideoReferenceRole

  @Column({
    type: 'varchar',
    length: 40,
    nullable: true,
    comment: '用户起的名称，只用于展示和关联分镜资源时的默认名称；未命名为空',
  })
  name: string | null

  @Column({
    type: 'uuid',
    nullable: true,
    comment: '从素材库添加时为来源素材 id，此时与素材共用存储文件；直接上传为空',
  })
  assetId: string | null

  @Column({
    type: 'varchar',
    length: 16,
    default: 'upload',
    comment:
      '来源，见 VideoReferenceOrigin：upload 上传、asset 从素材库添加、ai_generated 素材拓展生成；AI 生成的图片不能作为实拍依据',
  })
  origin: VideoReferenceOrigin

  @Column({ type: 'varchar', length: 300, comment: '图片的存储 key' })
  storageKey: string

  @Column({ type: 'varchar', length: 32, comment: '图片的 MIME 类型' })
  contentType: string

  @Column({ type: 'varchar', length: 64, comment: '图片内容的 sha256' })
  sha256: string

  @CreateDateColumn({ type: 'timestamptz', comment: '上传时间' })
  createdAt: Date
}
