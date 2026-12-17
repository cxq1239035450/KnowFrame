/**
 * @file 视频生成任务实体
 * @description 视频工作室的生成任务：创作模板（外贸产品 / 自由创作）、用户素材（文案、参考图片、时长、画幅、发布目标、内容风格与画面风格、可选的行业、对话创建时确认的创意要点）、Agent 写出的脚本、提示词、发布文案、推荐 Hashtag 与创作依据、写脚本时参考的行业版位画像、爆款规律与知识库资料、写脚本时遵守的已审批审核经验、bot 脚本审核意见（含审核时的内容摘要，用于说明审核失效原因）、当前一轮审核建议的处理状态与最近一次定向优化范围、最近一次写脚本时采用的镜头生成设置、执行状态、最近一次成片与独立剪辑快照，镜头原生声音开关、成片字幕烧录开关、画质、模型、生成方式（逐镜头或整段）与第一段引导方式（参考图或首帧）、写脚本时结合的企业画像与外贸预设配置（自由创作为空）、创建时选用的角色卡名称快照，当前选用与人工确认的产品三视图设定图，以及素材拓展需求分析的版本号与失败原因。attempt 每提交一次脚本、定向优化、生成前审核或渲染加 1；draftRevision 在草稿内容（脚本、分镜、提示词与镜头生成设置）每变化一次加 1，与 attempt 独立，历史快照见 video_draft_revisions；scriptReviewAttempt 每提交一次脚本校验加 1，用于生成幂等 jobId 并识别过期的队列任务。
 */
import {
  Column,
  ForeignKey,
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
  VideoClipGuideMode,
  VideoClipModel,
  VideoClipResolution,
  VideoClipSplitMode,
  VideoContentTemplate,
  VideoCreativeBasis,
  VideoGenerationStage,
  VideoGenerationStatus,
  VideoEdit,
  VideoGenerationCharacter,
  VideoShot,
  VideoRevisionTarget,
  VideoReviewLessonRef,
  VideoReviewSuggestionStates,
  VideoScriptSettings,
  VideoTradeOptions,
} from '@knowframe/shared'
import { VideoRenderEntity } from './video-render.entity'

/** 选用或确认的三视图设定图 id，或明确标记无需三视图；旧数据可能还带着按视角（front/side/back）的键，读取时忽略 */
export interface ProductViewIds {
  sheet?: string
  skipped?: boolean
}

/** 生成前审核时的内容摘要，审核失效时逐项比对得出具体原因；不对客户端暴露 */
export interface ProductionReviewBasis {
  /** 标题、脚本、分镜（含资源绑定）、提示词、时长与画幅的哈希 */
  content: string
  splitMode: VideoClipSplitMode
  guideMode: VideoClipGuideMode
  clipAudio: boolean
  clipModel: VideoClipModel | null
  firstFrame: string | null
  references: string[]
  /** 已确认的三视图设定图 id，跳过时为 skipped */
  sheet: string | null
  imageKey: string | null
}

@Entity('video_generations')
export class VideoGenerationEntity {
  @Column({
    type: 'jsonb',
    nullable: true,
    comment: '剪辑快照，含镜头素材 ID、独立字幕轨和原声设置',
  })
  edit?: VideoEdit | null

  @Column({
    type: 'boolean',
    default: false,
    comment:
      '镜头素材是否由 HappyWan 生成原生声音（环境声、动作声）；成片保留原声，关闭时成片为静音',
  })
  clipAudio: boolean

  @Column({
    type: 'boolean',
    default: true,
    comment: '成片是否烧录分镜字幕；关闭时脚本仍写字幕文字供审核参考，合成时不烧录',
  })
  captionsEnabled: boolean

  @Column({ type: 'jsonb', default: () => "'[]'", comment: '本轮明确要求重新付费生成的素材 id' })
  regenerateClipIds: string[]

  @Column({
    type: 'varchar',
    length: 8,
    nullable: true,
    comment: '镜头生成画质，见 VideoClipResolution；为空沿用服务端默认',
  })
  clipResolution: VideoClipResolution | null

  @Column({
    type: 'varchar',
    length: 32,
    nullable: true,
    comment: '镜头生成模型，见 VideoClipModel；为空沿用服务端默认',
  })
  clipModel: VideoClipModel | null

  @Column({
    type: 'varchar',
    length: 16,
    default: 'per_shot',
    comment:
      '多镜头的生成方式，见 VideoClipSplitMode：per_shot 逐镜头生成后拼接，single 整段一次生成',
  })
  clipSplitMode: VideoClipSplitMode

  @Column({
    type: 'varchar',
    length: 16,
    default: 'reference',
    comment:
      '第一段的画面引导方式，见 VideoClipGuideMode：reference 参考图，first_frame 严格使用首帧图',
  })
  clipGuideMode: VideoClipGuideMode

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

  @Column({
    type: 'text',
    nullable: true,
    comment:
      '对话创建时确认的创意方向与补充要求，写进脚本提示词，重写脚本时保留；表单创建或旧任务为空',
  })
  creativeBrief?: string | null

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
    type: 'varchar',
    length: 60,
    nullable: true,
    comment: '内容风格：预设名称或手动填写；为空表示不指定',
  })
  contentStyle: string | null

  @Column({
    type: 'varchar',
    length: 60,
    nullable: true,
    comment: '画面风格：预设名称或手动填写；为空表示不指定',
  })
  visualStyle: string | null

  @Column({
    type: 'uuid',
    nullable: true,
    comment: '关联的行业采集配置 id；为空时只取通用的画像与爆款规律',
  })
  topicId: string | null

  @ForeignKey('enterprise_profiles', { onDelete: 'RESTRICT' })
  @Column({
    type: 'uuid',
    nullable: true,
    comment: '所属企业工作空间 ID，创作与剪辑沿用此归属',
  })
  enterpriseProfileId: string | null

  @Column({
    type: 'varchar',
    length: 32,
    comment:
      '创作模板（trade_product 外贸产品 / free 自由创作），决定三视图门槛、脚本提示词与审核口径；历史任务为 trade_product',
  })
  contentTemplate: VideoContentTemplate

  @Column({
    type: 'jsonb',
    nullable: true,
    comment:
      '外贸预设配置（内容方向、预设、呈现形式、节奏、语气、运镜、目标采购商、核心信息、询盘动作）；为空表示自由创作',
  })
  tradeOptions: VideoTradeOptions | null

  @Column({
    type: 'jsonb',
    nullable: true,
    comment:
      '创建时选用的角色卡（id 与名称快照，最多 3 个）；写脚本时按 id 读取最新设定，为空表示未选用',
  })
  characters?: VideoGenerationCharacter[] | null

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

  @Column({
    type: 'int',
    default: 0,
    comment:
      '草稿版本号：脚本、分镜、提示词或镜头生成设置每变化一次加 1，保存草稿时作为条件防止覆盖；与 attempt 相互独立',
  })
  draftRevision: number

  @Column({
    type: 'jsonb',
    default: () => "'{}'",
    comment: '当前选用的三视图设定图 id（sheet 键）',
  })
  productViewIds: ProductViewIds

  @Column({
    type: 'jsonb',
    nullable: true,
    comment: '人工确认时选用的三视图设定图 id（sheet 键）；与当前选用不一致即视为未确认',
  })
  productViewsConfirmedIds: ProductViewIds | null

  @Column({ type: 'timestamptz', nullable: true, comment: '三视图最近一次人工确认的时间' })
  productViewsConfirmedAt: Date | null

  @Column({
    type: 'int',
    default: 0,
    comment:
      '三视图版本号：每次生成、上传或切换版本加 1，写入时作为条件防止并发覆盖，生成的 jobId 也用它',
  })
  productViewRound: number

  @Column({
    type: 'int',
    default: 0,
    comment: '素材需求分析的版本号，每次请求 Agent 分析加 1，用于生成幂等 jobId',
  })
  materialProposalRound: number

  @Column({ type: 'text', nullable: true, comment: '最近一次素材需求分析失败的原因' })
  materialProposalError: string | null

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
    type: 'jsonb',
    default: () => "'[]'",
    comment:
      '最近一次写脚本时采用的已审批审核经验（引用、分组与规则，顺序即提示词中的 L1、L2…），生成前审核按同一批核对',
  })
  reviewLessons: VideoReviewLessonRef[]

  @Column({
    type: 'varchar',
    length: 16,
    nullable: true,
    comment: 'bot 脚本校验状态，见 BotReviewStatus；为空表示尚未提交校验',
  })
  scriptReviewStatus: BotReviewStatus | null

  @Column({
    type: 'jsonb',
    nullable: true,
    comment:
      '最近一次写脚本时采用的镜头生成设置（原生声音、字幕、生成方式、引导方式、模型、是否已有首帧图）；之后改动这些设置时页面据此提示重写脚本，为空表示旧任务或尚未写脚本',
  })
  scriptSettings?: VideoScriptSettings | null

  @Column({ type: 'jsonb', nullable: true, comment: 'bot 对当前脚本给出的评分表' })
  scriptReviewScorecard:
    | (Scorecard & {
        productionHash?: string
        productionBasis?: ProductionReviewBasis
        revisedTarget?: VideoRevisionTarget
      })
    | null

  @Column({ type: 'text', nullable: true, comment: '最近一次脚本校验失败的原因' })
  scriptReviewError: string | null

  @Column({ type: 'int', default: 0, comment: '已提交的脚本校验次数，用于生成幂等 jobId' })
  scriptReviewAttempt: number

  @Column({ type: 'timestamptz', nullable: true, comment: '脚本校验状态最近一次变化的时间' })
  scriptReviewUpdatedAt: Date | null

  @Column({
    type: 'timestamptz',
    nullable: true,
    comment: '最近一次提交脚本校验或生成前审核的时间，供页面计算审核耗时；未提交时为空',
  })
  scriptReviewStartedAt: Date | null

  @Column({
    type: 'jsonb',
    nullable: true,
    comment:
      '当前一轮生成前审核建议的处理状态：审核完成时间与各条建议（问题序号）的已处理 / 忽略标记；为空表示未标记',
  })
  scriptReviewSuggestions: VideoReviewSuggestionStates | null

  @Index()
  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt: Date
}
