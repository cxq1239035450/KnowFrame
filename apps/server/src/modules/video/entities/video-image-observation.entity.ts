/**
 * @file 生成前审核图片描述缓存实体
 * @description 视觉 Agent 对单张审核图片给出的可观察事实，按工作空间、用途、图片内容 sha256 与提示词版本唯一；重新审核时未变化的图片直接复用，不再交给 Agent。素材对照结论也存在这里，sha256 为整组图片的内容摘要。只写入已通过安全检查的文字，不保存图片、存储位置或用户命名。
 */
import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm'
import type { ReviewImageKind } from '@enums/video-review.enum'
import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('video_image_observations')
@Index('IDX_video_image_observations_key', ['workspaceId', 'kind', 'sha256', 'promptVersion'], {
  unique: true,
})
export class VideoImageObservationEntity extends WorkspaceRow {
  @PrimaryColumn({ type: 'uuid', comment: '图片描述 id' })
  id: string

  @Column({ type: 'varchar', length: 16, comment: '图片在审核中的用途，见 ReviewImageKind' })
  kind: ReviewImageKind

  @Column({
    type: 'varchar',
    length: 64,
    comment: '图片内容的 sha256；素材对照结论为整组图片（用途、名称与内容）的摘要',
  })
  sha256: string

  @Column({ type: 'int', comment: '生成描述时的提示词版本，提示词变化后旧描述不再使用' })
  promptVersion: number

  @Column({ type: 'text', comment: '视觉 Agent 给出的可观察事实或素材对照结论' })
  observation: string

  @Column({ type: 'varchar', length: 64, comment: '给出描述的 Agent 引擎' })
  engine: string

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date
}
