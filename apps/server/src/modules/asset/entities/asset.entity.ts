/**
 * @file 素材实体
 * @description 工作空间素材库中的一张图片：直接上传，或从生成任务的参考图、三视图设定图手动存入。同一工作空间内按内容 sha256 去重，文件按工作空间与哈希存放、写入后不再改动；归档只改状态，不删除文件，已引用它的生成任务继续可用。
 */
import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm'
import type { AssetAuthenticity, AssetKind, AssetSource, AssetStatus } from '@knowframe/shared'
import { WorkspaceRow } from '@common/workspace/workspace-row'

@Entity('assets')
@Index('IDX_assets_workspace_sha256', ['workspaceId', 'sha256'], { unique: true })
@Index('IDX_assets_status_updated_at', ['status', 'updatedAt'])
export class AssetEntity extends WorkspaceRow {
  @PrimaryColumn({ type: 'uuid', comment: '素材 id' })
  id: string

  @Column({ type: 'varchar', length: 16, comment: '素材类型，见 AssetKind' })
  kind: AssetKind

  @Column({ type: 'varchar', length: 60, comment: '素材名称' })
  name: string

  @Column({ type: 'text', default: '', comment: '人工填写的画面描述，供挑选素材和 Agent 了解画面' })
  description: string

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb", comment: '标签（字符串数组）' })
  tags: string[]

  @Column({
    type: 'text',
    default: '',
    comment: '小写的名称、描述与 #标签# 拼接，供关键词与标签筛选，随可编辑信息一起更新',
  })
  searchText: string

  @Column({ type: 'varchar', length: 16, comment: '真实性，见 AssetAuthenticity' })
  authenticity: AssetAuthenticity

  @Column({ type: 'varchar', length: 24, comment: '来源，见 AssetSource' })
  source: AssetSource

  @Column({ type: 'uuid', nullable: true, comment: '从生成任务存入时为该任务 id，上传为空' })
  sourceGenerationId: string | null

  @Column({
    type: 'uuid',
    nullable: true,
    comment: '从生成任务存入时为来源参考图或三视图版本的 id，上传为空',
  })
  sourceRef: string | null

  @Column({ type: 'varchar', length: 16, comment: '状态，见 AssetStatus' })
  status: AssetStatus

  @Column({ type: 'varchar', length: 300, comment: '文件的存储 key' })
  storageKey: string

  @Column({ type: 'varchar', length: 32, comment: '文件的 MIME 类型' })
  contentType: string

  @Column({ type: 'int', comment: '文件字节数' })
  bytes: number

  @Column({ type: 'varchar', length: 64, comment: '文件内容的 sha256，用于去重' })
  sha256: string

  @Column({ type: 'int', nullable: true, comment: '图片宽度（像素），无法识别时为空' })
  width: number | null

  @Column({ type: 'int', nullable: true, comment: '图片高度（像素），无法识别时为空' })
  height: number | null

  @Column({ type: 'int', default: 0, comment: '被添加为参考图的次数' })
  usageCount: number

  @Column({ type: 'timestamptz', nullable: true, comment: '最近一次被添加为参考图的时间' })
  lastUsedAt: Date | null

  @CreateDateColumn({ type: 'timestamptz', comment: '存入时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
