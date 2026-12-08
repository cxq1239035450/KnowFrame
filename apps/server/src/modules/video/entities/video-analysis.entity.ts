/**
 * @file 视频分析实体
 * @description 参考/竞品视频分析任务：上传的视频（存储 key、格式、sha256）、ffprobe 读出的时长与尺寸、Agent 的结构化分析结果、bot 校验评分表与提交入库审批后的候选 id。attempt / reviewAttempt 每提交一次分析 / 校验加 1，用于生成幂等 jobId 并识别过期的队列任务。同一视频可以带不同关注点多次分析，sha256 不唯一。
 */
import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm'
import type {
  BotReviewStatus,
  Scorecard,
  VideoAnalysisResult,
  VideoAnalysisStatus,
} from '@knowframe/shared'

@Entity('video_analyses')
export class VideoAnalysisEntity {
  /** 由服务端在入库前生成，视频的存储 key 需要用到它 */
  @PrimaryColumn({ type: 'uuid', comment: '分析任务 id' })
  id: string

  @Column({ type: 'varchar', length: 120, comment: '标题' })
  title: string

  @Column({ type: 'varchar', length: 2000, nullable: true, comment: '视频的原始链接' })
  sourceUrl: string | null

  @Column({ type: 'text', nullable: true, comment: '用户填写的分析关注点' })
  note: string | null

  @Column({ type: 'varchar', length: 300, comment: '视频文件的存储 key' })
  storageKey: string

  @Column({ type: 'varchar', length: 64, comment: '视频文件的 MIME 类型' })
  contentType: string

  @Column({ type: 'int', comment: '视频文件字节数' })
  bytes: number

  @Column({ type: 'varchar', length: 64, comment: '视频文件内容的 sha256' })
  sha256: string

  @Column({ type: 'double precision', nullable: true, comment: '视频时长（秒），分析前为空' })
  durationSec: number | null

  @Column({ type: 'int', nullable: true, comment: '画面宽度（像素），分析前为空' })
  width: number | null

  @Column({ type: 'int', nullable: true, comment: '画面高度（像素），分析前为空' })
  height: number | null

  @Column({ type: 'varchar', length: 16, comment: '状态，见 VideoAnalysisStatus' })
  status: VideoAnalysisStatus

  @Column({ type: 'text', nullable: true, comment: '最近一次分析失败的原因' })
  error: string | null

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '完成分析的 Agent 引擎' })
  engine: string | null

  @Column({ type: 'jsonb', nullable: true, comment: 'Agent 输出的结构化分析结果' })
  result: VideoAnalysisResult | null

  @Column({ type: 'int', default: 0, comment: '已提交的分析次数，用于生成幂等 jobId' })
  attempt: number

  @Column({
    type: 'varchar',
    length: 16,
    nullable: true,
    comment: 'bot 校验状态，见 BotReviewStatus；为空表示尚未提交校验',
  })
  reviewStatus: BotReviewStatus | null

  @Column({ type: 'jsonb', nullable: true, comment: 'bot 对分析结果给出的评分表' })
  reviewScorecard: Scorecard | null

  @Column({ type: 'text', nullable: true, comment: '最近一次校验失败的原因' })
  reviewError: string | null

  @Column({ type: 'int', default: 0, comment: '已提交的校验次数，用于生成幂等 jobId' })
  reviewAttempt: number

  @Column({ type: 'timestamptz', nullable: true, comment: '校验状态最近一次变化的时间' })
  reviewUpdatedAt: Date | null

  @Column({ type: 'uuid', nullable: true, comment: '提交入库审批后生成的知识库候选 id' })
  candidateId: string | null

  @Index()
  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
