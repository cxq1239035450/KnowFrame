/**
 * @file 企业画像实体
 * @description 保存 Agent 阅读企业官网生成、可人工编辑的企业画像：官网与归一化域名（唯一，同一官网只保留一个画像）、补充说明、生成状态与次数（用于幂等的 jobId）、画像内容、内容版本（每次生成或编辑加 1）、是否经过人工编辑、最近一次提交入库审批的候选与对应版本，以及由画像创建的行业采集配置。
 */
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm'
import type { EnterpriseProfileContent, EnterpriseProfileStatus } from '@knowframe/shared'

@Entity('enterprise_profiles')
export class EnterpriseProfileEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ type: 'varchar', length: 500, comment: '企业官网链接' })
  website: string

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 255, comment: '归一化的官网域名（小写、去掉 www.），唯一' })
  websiteHost: string

  @Column({ type: 'text', nullable: true, comment: '生成画像时给 Agent 的补充说明' })
  note: string | null

  @Column({
    type: 'varchar',
    length: 16,
    comment: '状态：generating 生成中，completed 已完成，failed 失败',
  })
  status: EnterpriseProfileStatus

  @Column({ type: 'int', default: 0, comment: '已提交的生成次数，用于生成幂等的队列 jobId' })
  attempt: number

  @Column({ type: 'jsonb', nullable: true, comment: '画像内容，生成完成前为空' })
  content: EnterpriseProfileContent | null

  @Column({ type: 'text', nullable: true, comment: '生成失败的原因' })
  error: string | null

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '生成画像的 Agent 引擎' })
  engine: string | null

  @Column({ type: 'int', default: 0, comment: '内容版本，每次生成或编辑加 1' })
  revision: number

  @Column({ type: 'boolean', default: false, comment: '当前内容是否经过人工编辑' })
  edited: boolean

  @Column({ type: 'uuid', nullable: true, comment: '最近一次提交入库审批的候选 id' })
  candidateId: string | null

  @Column({ type: 'int', nullable: true, comment: '最近一次提交入库审批时的内容版本' })
  candidateRevision: number | null

  @Column({ type: 'uuid', nullable: true, comment: '由画像创建的行业采集配置 id' })
  topicId: string | null

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
