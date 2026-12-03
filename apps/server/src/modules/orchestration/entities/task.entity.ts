/**
 * @file 任务实体
 * @description 记录需求、执行计划、状态机当前状态、成片交付物与返工轮数，是编排流程的唯一状态来源。
 */
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm'
import type { TaskPlanStep, TaskStatus, VideoDeliverable } from '@knowframe/shared'

@Entity('tasks')
export class TaskEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ type: 'varchar', length: 200, comment: '任务标题' })
  title: string

  @Column({ type: 'text', comment: '需求描述' })
  requirement: string

  @Column({ type: 'jsonb', comment: '采集关键词' })
  keywords: string[]

  @Index()
  @Column({ type: 'varchar', length: 32, comment: '任务状态，见 TaskStatus' })
  status: TaskStatus

  @Column({ type: 'jsonb', comment: '执行计划' })
  plan: TaskPlanStep[]

  @Column({ type: 'jsonb', nullable: true, comment: '最近一轮的成片交付物' })
  deliverable: VideoDeliverable | null

  @Column({ type: 'int', default: 0, comment: '已返工轮数，首轮制作为 0' })
  reworkRound: number

  @Column({ type: 'text', nullable: true, comment: '失败或转人工的原因' })
  failureReason: string | null

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
