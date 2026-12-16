/**
 * @file 采集批次实体
 * @description 记录一次采集（热点资讯或爆款内容；手动或定时触发）关联的行业采集配置、关键词、Hashtag、来源类型、版位、市场与语言、新内容自动拆解的补充维度、爆款内容检索策略、采集方式与引擎、处理结果，bot 校验状态、评分表、提交入库审批的候选数与生成的用户画像数，以及爆款规律总结的状态与结果；review_attempt、summary_attempt 分别用于生成幂等的校验与总结 jobId，并让过期的任务被跳过；schedule_key（<本地日期>-<HHmm>-<配置 id>-<类型>）在企业内唯一，保证同一配置的同一执行时刻只创建一次批次。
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
  BotReviewStatus,
  IntelCollectionKind,
  IntelCollectionStatus,
  IntelCollector,
  IntelSourceType,
  IntelTrigger,
  OutputLanguage,
  PublishMarket,
  Scorecard,
  SocialPlacement,
  SocialSearchStrategy,
  SocialTrendSummary,
  TrendSummaryStatus,
  VideoAnalysisAspect,
} from '@knowframe/shared'

@Entity('intel_collections')
@Index(['profileId', 'scheduleKey'], { unique: true })
export class IntelCollectionEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({
    type: 'varchar',
    length: 16,
    default: 'news',
    comment: '类型：news 热点资讯，social 爆款内容',
  })
  kind: IntelCollectionKind

  @Column({
    type: 'varchar',
    length: 16,
    default: 'manual',
    comment: '触发方式：manual 手动，schedule 定时',
  })
  trigger: IntelTrigger

  @Column({
    type: 'varchar',
    length: 64,
    nullable: true,
    comment: '定时采集的幂等键 <本地日期>-<HHmm>-<配置 id>-<类型>，其他触发方式为空',
  })
  scheduleKey: string | null

  @Index()
  @Column({ type: 'uuid', nullable: true, comment: '关联的行业采集配置 id，未关联为空' })
  topicId: string | null

  @ForeignKey('enterprise_profiles', { onDelete: 'RESTRICT' })
  @Column({
    type: 'uuid',
    nullable: true,
    comment: '所属企业工作空间 ID，采集与入库沿用此归属',
  })
  profileId: string | null

  @Column({ type: 'jsonb', comment: '检索关键词' })
  keywords: string[]

  @Column({ type: 'jsonb', default: [], comment: '爆款内容的检索 Hashtag（热点资讯为空）' })
  hashtags: string[]

  @Column({ type: 'jsonb', comment: '采集的来源类型：热点资讯只采集 industry，爆款内容为空' })
  sourceTypes: IntelSourceType[]

  @Column({ type: 'jsonb', default: [], comment: '爆款内容覆盖的版位（热点资讯为空）' })
  placements: SocialPlacement[]

  @Column({
    type: 'jsonb',
    default: [],
    comment: '爆款内容新内容自动拆解时分析的补充维度（热点资讯为空）',
  })
  analysisAspects: VideoAnalysisAspect[]

  @Column({
    type: 'jsonb',
    default: [],
    comment: '爆款内容采集使用的检索策略（热点资讯为空），见 SocialSearchStrategy',
  })
  searchStrategies: SocialSearchStrategy[]

  @Column({ type: 'varchar', length: 16, default: 'global', comment: '目标市场，见 PublishMarket' })
  market: PublishMarket

  @Column({
    type: 'varchar',
    length: 16,
    nullable: true,
    comment: '内容语言，见 OutputLanguage；为空表示不限',
  })
  language: OutputLanguage | null

  @Column({ type: 'jsonb', default: [], comment: '本批次采集到的爆款内容 id（含之前已采集过的）' })
  videoIds: string[]

  @Column({ type: 'varchar', length: 16, comment: '采集方式：agent 或 crawler' })
  collector: IntelCollector

  @Column({
    type: 'varchar',
    length: 64,
    nullable: true,
    comment: '实际执行采集的引擎，如 agy、codex、firecrawl',
  })
  engine: string | null

  @Index()
  @Column({
    type: 'varchar',
    length: 16,
    comment: '状态：collecting 采集中，reviewing 校验中，completed 已完成，failed 采集失败',
  })
  status: IntelCollectionStatus

  @Column({ type: 'text', nullable: true, comment: '采集失败或提交入库审批失败的原因' })
  error: string | null

  @Column({ type: 'int', default: 0, comment: '管线处理后的资料数' })
  itemCount: number

  @Column({ type: 'int', default: 0, comment: '其中首次采集到的资料数' })
  newItemCount: number

  @Column({
    type: 'varchar',
    length: 16,
    comment: 'bot 校验状态：pending 待校验，running 校验中，completed 已完成，failed 失败',
  })
  reviewStatus: BotReviewStatus

  @Column({ type: 'jsonb', nullable: true, comment: 'bot 评分表' })
  reviewScorecard: Scorecard | null

  @Column({ type: 'text', nullable: true, comment: 'bot 校验失败原因' })
  reviewError: string | null

  @Column({ type: 'int', default: 0, comment: '已提交的校验次数，用于生成幂等的队列 jobId' })
  reviewAttempt: number

  @Column({ type: 'timestamptz', nullable: true, comment: 'bot 校验状态的更新时间' })
  reviewUpdatedAt: Date | null

  @Column({ type: 'int', default: 0, comment: '提交入库审批的候选数' })
  candidateCount: number

  @Column({ type: 'int', default: 0, comment: '爆款内容采集后生成的用户画像数' })
  personaCount: number

  @Column({
    type: 'varchar',
    length: 16,
    default: 'none',
    comment: '爆款规律总结状态：none 无，generating 生成中，completed 已完成，failed 失败',
  })
  summaryStatus: TrendSummaryStatus

  @Column({
    type: 'int',
    default: 0,
    comment: '已提交的爆款规律总结次数，用于生成幂等的队列 jobId',
  })
  summaryAttempt: number

  @Column({ type: 'jsonb', nullable: true, comment: '爆款内容批次的爆款规律总结' })
  trendSummary: SocialTrendSummary | null

  @Column({ type: 'text', nullable: true, comment: '爆款规律总结生成失败的原因' })
  summaryError: string | null

  @Column({ type: 'uuid', nullable: true, comment: '爆款规律总结提交入库审批后的候选 id' })
  summaryCandidateId: string | null

  @Index()
  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
