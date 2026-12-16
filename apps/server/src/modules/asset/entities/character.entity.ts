/**
 * @file 角色卡实体
 * @description 工作空间中的一个可复用角色：名称、外观、服装、性格、说话语气与预留的音色 id，写脚本时注入提示词并按名称绑定参考图。可用角色的名称在工作空间内唯一；sheetRound 是设定图生成的版本号，每提交一次生成加 1，用于幂等 jobId 并识别过期任务；已确认的设定图记为素材 id。归档只改状态，已选用它的生成任务不受影响。
 */
import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm'
import type { CharacterStatus } from '@knowframe/shared'
import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('characters')
@Index('IDX_characters_workspace_name_active', ['workspaceId', 'name'], {
  unique: true,
  where: `"status" = 'active'`,
})
@Index('IDX_characters_status_updated_at', ['status', 'updatedAt'])
export class CharacterEntity extends WorkspaceRow {
  @PrimaryColumn({ type: 'uuid', comment: '角色 id' })
  id: string

  @Column({
    type: 'varchar',
    length: 40,
    comment: '角色名称，脚本中原样使用并作为分镜资源名称；可用角色在工作空间内唯一',
  })
  name: string

  @Column({ type: 'text', default: '', comment: '外观：脸型、发型、肤色、体型等' })
  appearance: string

  @Column({ type: 'text', default: '', comment: '服装与配饰' })
  wardrobe: string

  @Column({ type: 'text', default: '', comment: '性格' })
  personality: string

  @Column({ type: 'text', default: '', comment: '说话语气，角色台词与口播按此书写' })
  speakingTone: string

  @Column({
    type: 'varchar',
    length: 100,
    nullable: true,
    comment: '预留给后续配音的音色 id，当前不使用',
  })
  voiceId: string | null

  @Column({ type: 'varchar', length: 16, comment: '状态，见 CharacterStatus' })
  status: CharacterStatus

  @Column({
    type: 'int',
    default: 0,
    comment: '设定图生成的版本号，每提交一次生成加 1，用于生成幂等 jobId 并识别过期任务',
  })
  sheetRound: number

  @Column({
    type: 'uuid',
    nullable: true,
    comment: '已确认的设定图对应的素材 id；未确认为空，删除该图片时清空',
  })
  confirmedSheetAssetId: string | null

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
