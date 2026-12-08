/**
 * @file 视频生成任务实体
 * @description 视频工作室的生成任务：用户素材（文案、参考图片、时长、画幅、发布目标、可选的行业）、Agent 写出的脚本、提示词、发布文案、推荐 Hashtag 与创作依据、写脚本时参考的行业版位画像、爆款规律与知识库资料、bot 脚本校验评分表、执行状态与最近一次成片。attempt 每提交一次脚本或渲染加 1、scriptReviewAttempt 每提交一次脚本校验加 1，用于生成幂等 jobId 并识别过期的队列任务。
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
  BotReviewStatus,
  Citation,
  OutputLanguage,
  PublishMarket,
  PublishPlacement,
  Scorecard,
  VideoAspectRatio,
  VideoCreativeBasis,
  VideoGenerationStage,
  VideoGenerationStatus,
  VideoShot,
} from '@knowframe/shared'
import { VideoRenderEntity } from './video-render.entity'

@Entity('video_generations')
export class VideoGenerationEntity {
  /** 由服务端在入库前生成，参考图片的存储 key 需要用到它 */
  @PrimaryColumn({ type: 'uuid', comment: '生成任务 id' })
  id: string

  @Column({ type: 'varchar', length: 16, comment: '状态，见 VideoGenerationStatus' })
  status: VideoGenerationStatus

  @Column({
    type: 'varchar',
    length: 16,
    nullable: true,
    comment: '失败所在阶段：script 脚本，video 渲染',
  })
  failedStage: VideoGenerationStage | null

  @Column({ type: 'text', nullable: true, comment: '最近一次失败的原因' })
  error: string | null

  @Column({ type: 'text', nullable: true, comment: '用户提供的文案' })
  inputText: string | null

  @Column({ type: 'varchar', length: 300, nullable: true, comment: '参考图片的存储 key' })
  imageKey: string | null

  @Column({ type: 'varchar', length: 32, nullable: true, comment: '参考图片的 MIME 类型' })
  imageContentType: string | null

  @Column({ type: 'int', comment: '视频时长（秒）' })
  durationSec: number

  @Column({ type: 'varchar', length: 8, comment: '画幅，见 VideoAspectRatio' })
  aspectRatio: VideoAspectRatio

  @Column({ type: 'varchar', length: 32, comment: '发布投放位置，见 PublishPlacement' })
  placement: PublishPlacement

  @Column({ type: 'varchar', length: 16, comment: '目标市场，见 PublishMarket' })
  market: PublishMarket

  @Column({ type: 'varchar', length: 16, comment: '字幕与标题的输出语言，见 OutputLanguage' })
  outputLanguage: OutputLanguage

  @Column({
    type: 'uuid',
    nullable: true,
    comment: '关联的行业采集配置 id；为空时只取通用的画像与爆款规律',
  })
  topicId: string | null

  @Column({ type: 'varchar', length: 120, nullable: true, comment: '视频标题' })
  title: string | null

  @Column({ type: 'text', nullable: true, comment: 'Agent 对参考图片的画面描述' })
  imageDescription: string | null

  @Column({ type: 'text', nullable: true, comment: '按时间分段的完整脚本' })
  script: string | null

  @Column({ type: 'jsonb', default: () => "'[]'", comment: '首尾相接覆盖整条视频的分段' })
  shots: VideoShot[]

  @Column({ type: 'text', nullable: true, comment: '文生视频提示词' })
  videoPrompt: string | null

  @Column({ type: 'text', nullable: true, comment: '负面提示词' })
  negativePrompt: string | null

  @Column({ type: 'text', nullable: true, comment: '发布到平台时填写的视频描述' })
  publishCopy: string | null

  @Column({ type: 'jsonb', default: () => "'[]'", comment: '推荐 Hashtag，形如 #skincare' })
  hashtags: string[]

  @Column({
    type: 'jsonb',
    nullable: true,
    comment: '创作依据：开场钩子模式、创作思路与参考资料编号',
  })
  creativeBasis: VideoCreativeBasis | null

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '写脚本的 Agent 引擎' })
  scriptEngine: string | null

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '最近一次成片的渲染引擎' })
  renderEngine: string | null

  @Column({ type: 'uuid', nullable: true, comment: '最近一次渲染出的成片 id' })
  renderId: string | null

  @ManyToOne(() => VideoRenderEntity, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn()
  render?: Relation<VideoRenderEntity> | null

  @Column({ type: 'int', default: 0, comment: '已提交的脚本与渲染次数，用于生成幂等 jobId' })
  attempt: number

  @Column({ type: 'int', default: 0, comment: '由 bot 校验自动触发的脚本修订次数' })
  autoRevisionCount: number

  @Column({
    type: 'jsonb',
    default: () => "'[]'",
    comment: '写脚本时参考的知识库资料（条目 id、版本、标题、来源）',
  })
  citations: Citation[]

  @Column({ type: 'jsonb', nullable: true, comment: '写脚本时参考的行业版位画像（条目 id、版本）' })
  personaCitation: Citation | null

  @Column({ type: 'jsonb', nullable: true, comment: '写脚本时参考的爆款规律总结（条目 id、版本）' })
  trendCitation: Citation | null

  @Column({
    type: 'varchar',
    length: 16,
    nullable: true,
    comment: 'bot 脚本校验状态，见 BotReviewStatus；为空表示尚未提交校验',
  })
  scriptReviewStatus: BotReviewStatus | null

  @Column({ type: 'jsonb', nullable: true, comment: 'bot 对当前脚本给出的评分表' })
  scriptReviewScorecard: Scorecard | null

  @Column({ type: 'text', nullable: true, comment: '最近一次脚本校验失败的原因' })
  scriptReviewError: string | null

  @Column({ type: 'int', default: 0, comment: '已提交的脚本校验次数，用于生成幂等 jobId' })
  scriptReviewAttempt: number

  @Column({ type: 'timestamptz', nullable: true, comment: '脚本校验状态最近一次变化的时间' })
  scriptReviewUpdatedAt: Date | null

  @Index()
  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
