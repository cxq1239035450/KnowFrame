/**
 * @file 镜头素材任务实体
 * @description 保存输入快照、上游素材版本、分组末镜下标、外部任务引用和已下载素材。分组信息仅供复用与剪辑，提交模型前由接入请求 schema 移除。
 */
import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm'
import type { VideoClipStatus, VideoClipSegment } from '@knowframe/shared'
import type { VideoGenRequest } from '@integrations/video-gen/video-gen.port'

import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('video_clips')
@Index(['generationId', 'inputHash'])
export class VideoClipEntity extends WorkspaceRow {
  @PrimaryColumn({ type: 'uuid', comment: '镜头素材任务 id' })
  id: string
  @Column({ type: 'uuid', comment: '所属生成任务 id' })
  generationId: string
  @Column({ type: 'int', comment: '零起始镜头序号' })
  shotIndex: number
  @Column({ type: 'varchar', length: 64, comment: '不含字幕的规范化生成输入哈希' })
  inputHash: string
  @Index({ unique: true })
  @Column({ type: 'varchar', length: 64, comment: '稳定提交键，明确重新生成时创建新键' })
  requestKey: string
  @Column({ type: 'jsonb', comment: '生成请求快照，含服务地址与固定工作流版本，不含密钥' })
  request: VideoGenRequest & Pick<VideoClipSegment, 'shotEndIndex'> & { previousClipId?: string }
  @Column({ type: 'varchar', length: 16, comment: '镜头素材状态，见 VideoClipStatus' })
  status: VideoClipStatus
  @Column({ type: 'varchar', length: 200, nullable: true, comment: 'ComfyUI prompt id' })
  externalId: string | null
  @Column({
    type: 'varchar',
    length: 200,
    nullable: true,
    comment: '可取得的云厂商 task id，供人工核对',
  })
  providerTaskId: string | null
  @Column({ type: 'varchar', length: 300, nullable: true, comment: '已落盘视频的存储 key' })
  storageKey: string | null
  @Column({ type: 'text', nullable: true, comment: '经过脱敏的失败或待核对说明' })
  error: string | null
  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date
  @UpdateDateColumn({ type: 'timestamptz', comment: '最近状态更新时间' })
  updatedAt: Date
}
