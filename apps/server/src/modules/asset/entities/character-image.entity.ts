/**
 * @file 角色图片实体
 * @description 角色卡中的一张图片：文件存放在素材库（assetId），这里记录它在角色中的用途、来源与排序。Agent 生成的设定图按角色与版本号唯一（队列重试不会重复登记），生成中或失败时没有素材；上传与素材库选取的图片直接为成功。删除只删这里的记录，素材保留在素材库。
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
import type {
  CharacterImageOrigin,
  CharacterImageRole,
  CharacterImageStatus,
} from '@knowframe/shared'
import { WorkspaceRow } from '@common/workspace/workspace-row'
import { CharacterEntity } from './character.entity'

@Entity('character_images')
@Index('IDX_character_images_character_round', ['characterId', 'round'], { unique: true })
@Index('IDX_character_images_character_sort', ['characterId', 'sortOrder'])
export class CharacterImageEntity extends WorkspaceRow {
  @PrimaryColumn({ type: 'uuid', comment: '角色图片 id' })
  id: string

  @Column({ type: 'uuid', comment: '所属角色 id' })
  characterId: string

  @ManyToOne(() => CharacterEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ foreignKeyConstraintName: 'FK_character_images_character' })
  character?: Relation<CharacterEntity>

  @Column({
    type: 'uuid',
    nullable: true,
    comment: '素材库中的素材 id；Agent 生成中或生成失败的设定图为空',
  })
  assetId: string | null

  @Column({ type: 'varchar', length: 8, comment: '用途，见 CharacterImageRole' })
  role: CharacterImageRole

  @Column({ type: 'varchar', length: 16, comment: '来源，见 CharacterImageOrigin' })
  origin: CharacterImageOrigin

  @Column({ type: 'varchar', length: 16, comment: '状态，见 CharacterImageStatus' })
  status: CharacterImageStatus

  @Column({ type: 'int', comment: '在角色图片中的顺序，从 0 开始' })
  sortOrder: number

  @Column({
    type: 'int',
    nullable: true,
    comment: 'Agent 生成时角色的设定图版本号；上传与素材库选取为空',
  })
  round: number | null

  @Column({ type: 'text', nullable: true, comment: '生成时附带的修改意见' })
  note: string | null

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '生成图片的 Agent 引擎' })
  engine: string | null

  @Column({ type: 'text', nullable: true, comment: '生成失败的原因' })
  error: string | null

  @CreateDateColumn({ type: 'timestamptz', comment: '添加时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
