/**
 * @file 审核经验整理记录实体
 * @description 每次把同一企业近期生成前审核的中、高严重度问题交给 Agent 归纳写稿经验的记录：触发方式、统计截止时间、交给 Agent 的问题快照（重试时复用同一批问题）、归纳出的经验与提交的入库候选 id。同一企业同时只能有一条排队或整理中的记录（部分唯一索引兜底）；下一次整理从最近一次完成记录的截止时间之后统计。
 */
import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm'
import type {
  VideoReviewLessonRunStatus,
  VideoReviewLessonTrigger,
} from '@knowframe/shared'
import { WorkspaceRow } from '@common/workspace/workspace-row'
import type { ReviewLessonIssue } from '../review-lessons/review-lesson-issues'
import type { NormalizedReviewLesson } from '../review-lessons/review-lesson-normalize'

@Entity('video_review_lesson_runs')
@Index('IDX_video_review_lesson_runs_active', ['workspaceId'], {
  unique: true,
  where: `"status" IN ('pending', 'running')`,
})
export class VideoReviewLessonRunEntity extends WorkspaceRow {
  @PrimaryColumn({ type: 'uuid', comment: '审核经验整理记录 id' })
  id: string

  @Column({ type: 'varchar', length: 16, comment: '触发方式，见 VideoReviewLessonTrigger' })
  trigger: VideoReviewLessonTrigger

  @Column({ type: 'varchar', length: 16, comment: '整理状态，见 VideoReviewLessonRunStatus' })
  status: VideoReviewLessonRunStatus

  @Column({
    type: 'timestamptz',
    comment: '统计截止时间：只整理上次完成整理之后、此时间之前完成的审核',
  })
  cutoffAt: Date

  @Column({ type: 'int', default: 0, comment: '交给 Agent 的问题数，任务开始前为 0' })
  issueCount: number

  @Column({
    type: 'jsonb',
    nullable: true,
    comment: '交给 Agent 的问题快照，任务重试时复用；任务开始前为空',
  })
  issues: ReviewLessonIssue[] | null

  @Column({ type: 'jsonb', default: () => `'[]'`, comment: 'Agent 归纳并经规范化的审核经验，含支撑问题编号' })
  lessons: NormalizedReviewLesson[]

  @Column({
    type: 'jsonb',
    nullable: true,
    comment: '已提交的入库候选 id；为空表示尚未提交，重试时只补做提交',
  })
  candidateIds: string[] | null

  @Column({ type: 'text', nullable: true, comment: '整理失败原因' })
  error: string | null

  @Index()
  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @Column({ type: 'timestamptz', nullable: true, comment: '整理完成时间' })
  completedAt: Date | null
}
