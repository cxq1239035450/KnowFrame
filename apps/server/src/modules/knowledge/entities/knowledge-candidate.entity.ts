/**
 * @file 入库候选实体
 * @description 保存等待写入知识库的内容（采集资料、视频分析结论）及其归属企业、Agent 评估、bot 评分表与人工审批结果；source_key 在企业内唯一，本企业的同一内容只产生一个候选，审批通过后按同一幂等键写入知识库。
 */
import {
  Column,
  ForeignKey,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm'
import type {
  KnowledgeAssessment,
  KnowledgeCandidateDecision,
  KnowledgeCandidateSource,
  KnowledgeCandidateStatus,
  KnowledgeEntryKind,
  Scorecard,
} from '@knowframe/shared'

@Entity('knowledge_candidates')
@Index(['profileId', 'sourceKey'], { unique: true })
@Index(['status', 'createdAt'])
export class KnowledgeCandidateEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ type: 'varchar', length: 32, comment: '来源：intel 采集资料，video-analysis 视频分析' })
  source: KnowledgeCandidateSource

  @Column({ type: 'varchar', length: 128, comment: '来源对象 id：情报资料 id 或视频分析 id' })
  sourceRef: string

  @Column({ type: 'varchar', length: 128, comment: '写入知识库时使用的幂等键' })
  sourceKey: string

  @Column({
    type: 'varchar',
    length: 16,
    comment: '写入后的条目类型：source 外部资料，analysis 视频分析',
  })
  kind: KnowledgeEntryKind

  @Column({ type: 'varchar', length: 500, comment: '标题' })
  title: string

  @Column({ type: 'text', comment: '待入库的正文' })
  content: string

  @Column({ type: 'text', nullable: true, comment: '来源地址' })
  sourceUrl: string | null

  @Column({ type: 'varchar', length: 100, nullable: true, comment: '写入后的分类' })
  category: string | null

  @Index('IDX_knowledge_candidates_profile_id')
  @ForeignKey('enterprise_profiles', { onDelete: 'RESTRICT' })
  @Column({
    type: 'uuid',
    nullable: true,
    comment: '所属企业工作空间 ID，审批时不可更改',
  })
  profileId: string | null

  @Column({ type: 'jsonb', default: {}, comment: '写入知识版本的元数据（溯源信息、内容哈希等）' })
  metadata: Record<string, unknown>

  @Column({ type: 'jsonb', nullable: true, comment: '来源对象的 bot 评分表' })
  scorecard: Scorecard | null

  @Column({
    type: 'varchar',
    length: 16,
    comment:
      '状态：assessing 评估中，pending 待审批，approved 已入库，rejected 已驳回，failed 评估失败',
  })
  status: KnowledgeCandidateStatus

  @Column({ type: 'jsonb', nullable: true, comment: 'Agent 的入库评估' })
  assessment: KnowledgeAssessment | null

  @Column({ type: 'text', nullable: true, comment: '评估失败原因' })
  assessError: string | null

  @Column({ type: 'int', default: 0, comment: '已提交的评估次数，用于生成幂等的队列 jobId' })
  assessAttempt: number

  @Column({
    type: 'varchar',
    length: 16,
    nullable: true,
    comment: '人工审批结论：approve 通过，reject 驳回',
  })
  decision: KnowledgeCandidateDecision | null

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '审批人' })
  decidedBy: string | null

  @Column({ type: 'text', nullable: true, comment: '审批备注' })
  decisionNote: string | null

  @Column({ type: 'timestamptz', nullable: true, comment: '审批时间' })
  decidedAt: Date | null

  @Column({ type: 'uuid', nullable: true, comment: '审批通过后写入的知识条目 id' })
  entryId: string | null

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
