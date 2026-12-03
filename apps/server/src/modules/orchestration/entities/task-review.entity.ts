/**
 * @file 审核记录实体
 * @description 每次提交审核新增一条记录，保留各轮的结论、意见与问题列表，用于复盘。
 */
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm'
import type { ReviewDecision } from '@knowframe/shared'

@Entity('task_reviews')
export class TaskReviewEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Index()
  @Column({ type: 'uuid', comment: '所属任务 id' })
  taskId: string

  @Column({ type: 'int', comment: '被审核的制作轮次' })
  round: number

  @Column({ type: 'varchar', length: 16, comment: '审核结论：approved 通过，rejected 打回' })
  decision: ReviewDecision

  @Column({ type: 'text', default: '', comment: '审核意见' })
  comments: string

  @Column({ type: 'jsonb', comment: '打回时的问题列表' })
  issues: string[]

  @CreateDateColumn({ type: 'timestamptz', comment: '提交时间' })
  createdAt: Date
}
