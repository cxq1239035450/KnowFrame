/**
 * @file 视频分析实体
 * @description 参考/竞品视频分析任务：视频来源（上传、链接或爆款内容自动分析）、分析时选择的补充维度与爆款内容的平台数据、视频文件（存储 key、格式、sha256；按链接分析时下载完成前为空；是否为 mock 下载的样例视频）、ffprobe 读出的时长与尺寸、Agent 查看的关键帧时间点、结构化分析结果、bot 校验评分表与提交入库审批后的候选 id。attempt / reviewAttempt 每提交一次分析 / 校验加 1，用于生成幂等 jobId 并识别过期的队列任务。同一视频可以带不同关注点多次分析，sha256 不唯一；企业内同一条爆款内容只有一个分析任务（profile_id 与 social_video_id 联合唯一）。
 */
import {
  Column,
  ForeignKey,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm'
import type {
  BotReviewStatus,
  Scorecard,
  StoredVideoAnalysisResult,
  VideoAnalysisAspect,
  VideoAnalysisOrigin,
  VideoAnalysisReference,
  VideoAnalysisStatus,
} from '@knowframe/shared'

@Entity('video_analyses')
@Index(['profileId', 'socialVideoId'], { unique: true })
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

  @Column({
    type: 'varchar',
    length: 16,
    default: 'upload',
    comment: '视频来源，见 VideoAnalysisOrigin',
  })
  origin: VideoAnalysisOrigin

  @Column({ type: 'uuid', nullable: true, comment: '来自爆款内容时对应的内容 id' })
  socialVideoId: string | null

  @ForeignKey('enterprise_profiles', { onDelete: 'RESTRICT' })
  @Column({ type: 'uuid', nullable: true, comment: '所属企业工作空间 ID，分析与入库沿用此归属' })
  profileId: string | null

  @Column({ type: 'jsonb', default: () => "'[]'", comment: '分析时选择的补充维度' })
  aspects: VideoAnalysisAspect[]

  @Column({
    type: 'jsonb',
    nullable: true,
    comment: '爆款内容的平台数据（互动数据、文案与评论样本）',
  })
  reference: VideoAnalysisReference | null

  @Column({
    type: 'varchar',
    length: 300,
    nullable: true,
    comment: '视频文件的存储 key；按链接分析时下载完成前为空',
  })
  storageKey: string | null

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '视频文件的 MIME 类型' })
  contentType: string | null

  @Column({ type: 'int', nullable: true, comment: '视频文件字节数' })
  bytes: number | null

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '视频文件内容的 sha256' })
  sha256: string | null

  @Column({
    type: 'boolean',
    default: false,
    comment: '视频文件是否为模拟下载的样例视频（与链接内容无关）',
  })
  mediaSimulated: boolean

  @Column({ type: 'double precision', nullable: true, comment: '视频时长（秒），分析前为空' })
  durationSec: number | null

  @Column({ type: 'int', nullable: true, comment: '画面宽度（像素），分析前为空' })
  width: number | null

  @Column({ type: 'int', nullable: true, comment: '画面高度（像素），分析前为空' })
  height: number | null

  @Column({
    type: 'jsonb',
    nullable: true,
    comment: 'Agent 分析时查看的关键帧时间点（秒），分析前为空',
  })
  frameTimes: number[] | null

  @Column({ type: 'varchar', length: 16, comment: '状态，见 VideoAnalysisStatus' })
  status: VideoAnalysisStatus

  @Column({ type: 'text', nullable: true, comment: '最近一次分析失败的原因' })
  error: string | null

  @Column({ type: 'varchar', length: 64, nullable: true, comment: '完成分析的 Agent 引擎' })
  engine: string | null

  /** 早期结果缺少运镜与补充维度，读取时用 readStoredResult 补齐 */
  @Column({ type: 'jsonb', nullable: true, comment: 'Agent 输出的结构化分析结果' })
  result: StoredVideoAnalysisResult | null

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
