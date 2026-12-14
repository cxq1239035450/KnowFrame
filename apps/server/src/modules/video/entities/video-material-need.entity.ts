/**
 * @file 素材拓展需求实体
 * @description 生成任务下素材拓展的一项需求：目标镜头、用途、生图提示词与名称，由 Agent 按脚本建议或用户手动新增；确认后由本机 Agent 生成图片，成功后作为 AI 生成的参考图加入任务并绑定到目标镜头。状态带条件更新推进，attempt 用于每次生成的幂等 jobId。完成后可“继续优化”生成更多版本（见素材图版本实体），adoptedVersion 记录参考图当前使用的版本，versionSeq 只增不减，保证删除版本后新版本号与队列 jobId 不会重复。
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
import type { VideoMaterialNeedOrigin, VideoMaterialNeedStatus } from '@knowframe/shared'
import { WorkspaceRow } from '@common/workspace/workspace-row'
import { VideoGenerationEntity } from './video-generation.entity'

@Entity('video_material_needs')
@Index(['generationId', 'position'])
export class VideoMaterialNeedEntity extends WorkspaceRow {
  @PrimaryColumn({ type: 'uuid', comment: '素材需求 id' })
  id: string

  @Column({ type: 'uuid', comment: '所属生成任务 id' })
  generationId: string

  @ManyToOne(() => VideoGenerationEntity, { onDelete: 'CASCADE' })
  @JoinColumn()
  generation?: Relation<VideoGenerationEntity>

  @Column({ type: 'int', comment: '清单中的顺序，从 0 开始' })
  position: number

  @Column({ type: 'jsonb', comment: '目标镜头序号（从 0 开始）数组' })
  shotIndexes: number[]

  @Column({ type: 'varchar', length: 60, comment: '用途说明' })
  purpose: string

  @Column({ type: 'text', comment: '生图提示词' })
  prompt: string

  @Column({
    type: 'varchar',
    length: 40,
    comment: '名称，生成后作为参考图名称与分镜资源名称',
  })
  name: string

  @Column({ type: 'varchar', length: 16, comment: '来源，见 VideoMaterialNeedOrigin' })
  origin: VideoMaterialNeedOrigin

  @Column({ type: 'varchar', length: 16, comment: '状态，见 VideoMaterialNeedStatus' })
  status: VideoMaterialNeedStatus

  @Column({ type: 'int', default: 0, comment: '已提交生成的次数，用于生成幂等 jobId' })
  attempt: number

  @Column({
    type: 'uuid',
    nullable: true,
    comment: '生成成功后加入的参考图 id；参考图删除后仍保留',
  })
  imageId: string | null

  @Column({
    type: 'int',
    nullable: true,
    comment: '参考图当前采用的版本号；首次生成完成前为空',
  })
  adoptedVersion: number | null

  @Column({
    type: 'int',
    default: 0,
    comment: '已分配的最大版本号，只增不减，用于继续优化的版本号与幂等 jobId',
  })
  versionSeq: number

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '生成图片的 Agent 引擎' })
  engine: string | null

  @Column({ type: 'text', nullable: true, comment: '最近一次生成失败的原因' })
  error: string | null

  @Column({
    type: 'text',
    nullable: true,
    comment: '完成时的补充说明，例如目标镜头已变化、未自动绑定',
  })
  note: string | null

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
