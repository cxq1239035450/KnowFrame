/**
 * @file 产品三视图设定图实体
 * @description 生成任务下三视图设定图（一张图内画出正面、侧面、背面）的一个版本：Agent 按轮次生成或人工上传；同一生成任务、图片类型与轮次唯一，保证队列重试不会重复登记。新数据的 view 固定为 sheet，旧版按视角分开的 front/side/back 行只保留历史。当前选用哪个版本记录在生成任务上，这里只保存全部历史版本。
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
import type { ProductViewSource, ProductViewStatus } from '@knowframe/shared'
import { VideoGenerationEntity } from './video-generation.entity'

import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('video_product_views')
@Index(['generationId', 'view', 'round'], { unique: true })
@Index(['generationId', 'createdAt'])
export class VideoProductViewEntity extends WorkspaceRow {
  /** 由服务端在入库前生成，图片的存储 key 需要用到它 */
  @PrimaryColumn({ type: 'uuid', comment: '视图图片 id' })
  id: string

  @Column({ type: 'uuid', comment: '所属生成任务 id' })
  generationId: string

  @ManyToOne(() => VideoGenerationEntity, { onDelete: 'CASCADE' })
  @JoinColumn()
  generation?: Relation<VideoGenerationEntity>

  @Column({
    type: 'varchar',
    length: 8,
    comment: '图片类型：sheet 为三视图设定图；front/side/back 为旧版单视角图片，只保留历史',
  })
  view: string

  @Column({ type: 'varchar', length: 16, comment: '来源，见 ProductViewSource' })
  source: ProductViewSource

  @Column({
    type: 'int',
    nullable: true,
    comment: 'Agent 生成时生成任务的三视图版本号；人工上传为空',
  })
  round: number | null

  @Column({ type: 'varchar', length: 16, comment: '状态，见 ProductViewStatus' })
  status: ProductViewStatus

  @Column({ type: 'varchar', length: 300, nullable: true, comment: '图片的存储 key' })
  storageKey: string | null

  @Column({ type: 'varchar', length: 32, nullable: true, comment: '图片的 MIME 类型' })
  contentType: string | null

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '图片内容的 sha256' })
  sha256: string | null

  @Column({ type: 'text', nullable: true, comment: '生成时附带的修改意见' })
  note: string | null

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '生成图片的 Agent 引擎' })
  engine: string | null

  @Column({ type: 'text', nullable: true, comment: '生成失败的原因' })
  error: string | null

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
