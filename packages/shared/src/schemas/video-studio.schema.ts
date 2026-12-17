/**
 * @file 视频工作室与剧本、运镜定向优化 schema
 * @description 定义短视频生成任务（素材、创作模板（外贸产品 / 自由创作）、可选的内容风格与画面风格、可选的角色卡（最多 3 个，创建时记录名称快照）、可选的外贸预设（内容方向、预设、呈现形式、节奏、语气、运镜、目标采购商、核心信息、询盘动作）与企业画像、可选的行业 → 取已审批的行业版位画像、爆款规律并检索知识库写脚本、发布文案与推荐 Hashtag → bot 校验脚本 → 三视图设定图人工确认 → 渲染，可选逐镜头拆分或整段生成、参考图或首帧引导、原生声音与是否烧录字幕，本地包装可选片头、自动生成或素材库背景音乐配乐与旁白）、创作依据、成片、5 维度评分与评分汇总的请求与响应结构；生成与渲染异步执行，客户端轮询生成任务状态。
 */
import { z } from 'zod'
import {
  RATING_DEFAULT_RATER_ID,
  RATING_MAX_COMMENT,
  RATING_MAX_RATER_ID,
  RATING_MAX_SCORE,
  RATING_MAX_TAG_LENGTH,
  RATING_MAX_TAGS,
  RATING_MIN_SCORE,
  RATING_SUMMARY_DEFAULT_LIMIT,
  RATING_SUMMARY_MAX_LIMIT,
  VIDEO_DEFAULT_ASPECT_RATIO,
  VIDEO_DEFAULT_CLIP_AUDIO,
  VIDEO_DEFAULT_DURATION_SEC,
  VIDEO_DURATION_MAX_SEC,
  VIDEO_DURATION_MIN_SEC,
  VIDEO_MAX_CAPTION,
  VIDEO_MAX_CREATIVE_RATIONALE,
  VIDEO_MAX_CREATIVE_REFS,
  VIDEO_MAX_HASHTAGS,
  VIDEO_MAX_HOOK_PATTERN,
  VIDEO_MAX_INPUT_TEXT,
  VIDEO_MAX_NEGATIVE_PROMPT,
  VIDEO_MAX_PROMPT,
  VIDEO_MAX_PUBLISH_COPY,
  VIDEO_MAX_REFERENCE_IMAGES,
  VIDEO_MAX_RENDER_META,
  VIDEO_MAX_REVISION_NOTE,
  VIDEO_MAX_SCRIPT,
  VIDEO_MAX_SHOT_VISUAL,
  VIDEO_MAX_SHOTS,
  VIDEO_MAX_CAPTIONS,
  VIDEO_MAX_STYLE,
  VIDEO_MAX_TARGETED_REVISION_NOTE,
  VIDEO_MAX_TITLE,
} from '../constants/video-studio.constants'
import {
  DEFAULT_OUTPUT_LANGUAGE,
  DEFAULT_PUBLISH_MARKET,
  DEFAULT_PUBLISH_PLACEMENT,
} from '../constants/video-publish.constants'
import {
  OutputLanguage,
  PublishMarket,
  PublishPlacement,
  RatingCriterionKey,
  VideoAspectRatio,
  VideoGenerationStage,
  VideoTaskDestination,
  VideoGenerationStatus,
  VideoRenderSource,
  VideoRevisionTarget,
} from '../enums/video-studio.enum'
import {
  VideoClipGuideMode,
  VideoContinuation,
  VideoCaptionPosition,
  WHOLE_VIDEO_SHOT_INDEX,
  VideoClipModel,
  VideoClipResolution,
  VideoClipSplitMode,
  ProductionCheckSeverity,
} from '../enums/video-clip.enum'
import {
  VideoCameraMotion,
  VideoContentDirection,
  VideoInquiryCtaId,
  VideoPace,
  VideoPrimaryFormat,
  VideoTone,
  VideoTradePresetId,
} from '../enums/video-trade.enum'
import { VIDEO_MAX_CORE_MESSAGE, VIDEO_MAX_TARGET_BUYER } from '../constants/video-trade.constants'
import { VIDEO_MAX_CREATIVE_BRIEF } from '../constants/video-brief.constants'
import { VideoContentTemplate } from '../enums/video-content-template.enum'
import { BotReviewSchema } from './bot-review.schema'
import {
  VideoReviewLessonRefsSchema,
  VideoReviewSuggestionKeysSchema,
  VideoReviewSuggestionStatesSchema,
} from './video-review-lesson.schema'
import { VideoCharacterIdsSchema, VideoGenerationCharacterSchema } from './character.schema'
import { PaginationQuerySchema } from './common.schema'
import { hashtagList } from './intel-social.schema'
import { CitationSchema } from './knowledge.schema'
import { type VideoShotResource, VideoShotResourcesSchema } from './video-reference.schema'
import { VideoTradeOptionsSchema } from './video-trade.schema'

/** multipart 表单中的空字符串视为未填写 */
const emptyToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value

/** multipart 表单中的布尔值：'true'/'1' 为 true，'false'/'0' 为 false，空串视为未填写；z.coerce.boolean 会把 'false' 转成 true，不能使用 */
const parseMultipartBoolean = (value: unknown): unknown => {
  if (typeof value !== 'string') return value
  const normalized = value.trim().toLowerCase()
  if (normalized === '') return undefined
  if (normalized === 'true' || normalized === '1') return true
  if (normalized === 'false' || normalized === '0') return false
  return value
}

/** 脚本中的一段：按时间首尾相接覆盖整条视频 */
export const VideoEntryGuideSchema = z.union([z.enum(VideoContinuation), z.uuid()])
export const VideoShotSchema = z.object({
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  visual: z.string().max(VIDEO_MAX_SHOT_VISUAL),
  resources: VideoShotResourcesSchema.optional(),
  /** 智能分组时，指定从该镜头开始新的生成片段。 */
  startNewGroup: z.boolean().optional(),
  /** 段首承接方式，UUID 表示本任务的指定关键帧。 */
  entryGuide: VideoEntryGuideSchema.optional(),
  /** 本镜不展示主产品（如外景、工程师口播、客户场景），生成时不附带产品三视图设定图。 */
  omitProductSheet: z.boolean().optional(),
  caption: z.string().max(VIDEO_MAX_CAPTION),
})
/**
 * 仅在本地合成时应用，不参与付费素材的版本匹配。
 * music 为 true 时加配乐：带 musicAssetId 用素材库中的背景音乐，否则用本地生成的循环配乐；music 不为 true 时忽略 musicAssetId。
 */
export const VideoFinishSchema = z
  .object({
    titleCard: z.boolean().optional(),
    music: z.boolean().optional(),
    musicAssetId: z.uuid().optional(),
    narration: z.boolean().optional(),
  })
  .strict()
export type VideoFinish = z.infer<typeof VideoFinishSchema>

/** 剪辑使用独立字幕轨，允许间隙，不能重叠。素材顺序对应原镜头或单个整段。 */
export const VideoEditSchema = z.object({
  finish: VideoFinishSchema.optional(),
  captionPosition: z.enum(VideoCaptionPosition).optional(),
  clipIds: z.array(z.uuid()).min(1).max(VIDEO_MAX_SHOTS),
  captionsEnabled: z.boolean(),
  keepAudio: z.boolean(),
  captions: z
    .array(VideoShotSchema.pick({ startSec: true, endSec: true, caption: true }))
    .max(VIDEO_MAX_CAPTIONS)
    .refine(
      rows =>
        rows.every(
          (row, i) => row.startSec >= (rows[i - 1]?.endSec ?? 0) && row.endSec > row.startSec,
        ),
      '字幕时间需递增且不能重叠',
    ),
})
export type VideoEdit = z.infer<typeof VideoEditSchema>
export const ComposeVideoRequestSchema = VideoEditSchema.extend({ attempt: z.int().nonnegative() })
export type ComposeVideoRequest = z.infer<typeof ComposeVideoRequestSchema>

export type VideoShot = z.infer<typeof VideoShotSchema>

/** 创作依据中的引用编号：P 行业版位画像，T 爆款规律总结，K 知识库资料 */
export const CREATIVE_REF_PATTERN = /^[PTK]\d{1,2}$/

/** 创作依据：脚本采用的开场钩子、创作思路，以及参考了哪些资料 */
export const VideoCreativeBasisSchema = z.object({
  hookPattern: z.string().max(VIDEO_MAX_HOOK_PATTERN),
  rationale: z.string().max(VIDEO_MAX_CREATIVE_RATIONALE),
  refs: z.array(z.string().regex(CREATIVE_REF_PATTERN)).max(VIDEO_MAX_CREATIVE_REFS),
})
export type VideoCreativeBasis = z.infer<typeof VideoCreativeBasisSchema>

/** 写脚本时采用的、会影响脚本写法的镜头生成设置；之后改动这些设置时，页面据此提示脚本可能不匹配 */
export const VideoScriptSettingsSchema = z.object({
  clipAudio: z.boolean(),
  captionsEnabled: z.boolean(),
  clipSplitMode: z.enum(VideoClipSplitMode),
  clipGuideMode: z.enum(VideoClipGuideMode),
  clipModel: z.enum(VideoClipModel).nullable(),
  /** 写脚本时是否已有首帧图 */
  hasFirstFrame: z.boolean(),
})
export type VideoScriptSettings = z.infer<typeof VideoScriptSettingsSchema>

/** 生成任务 */
export const VideoGenerationSchema = z.object({
  /** 镜头素材是否由 HappyWan 生成原生声音；成片保留素材原声，关闭时成片为静音 */
  clipAudio: z.boolean(),
  /** 成片是否烧录分镜字幕；关闭时脚本仍写字幕文字供审核，只是合成时不烧录 */
  captionsEnabled: z.boolean(),
  /** 镜头生成选择的画质与模型；null 表示沿用服务端默认 */
  clipResolution: z.enum(VideoClipResolution).nullable().optional(),
  clipModel: z.enum(VideoClipModel).nullable().optional(),
  /** 多镜头逐段拆分生成还是整段一次生成 */
  clipSplitMode: z.enum(VideoClipSplitMode),
  /** 第一段用参考图引导还是严格使用首帧图 */
  clipGuideMode: z.enum(VideoClipGuideMode),
  id: z.uuid(),
  status: z.enum(VideoGenerationStatus),
  failedStage: z.enum(VideoGenerationStage).nullable(),
  error: z.string().nullable(),
  inputText: z.string().nullable(),
  /** 对话创建时确认的创意要点；表单创建或旧任务为 null */
  creativeBrief: z.string().nullable().optional(),
  /** 产品原图地址：用于写脚本、生成三视图与素材拓展，不作为视频首帧（首帧单独上传）；没有图片时为 null */
  imageUrl: z.string().nullable(),
  durationSec: z.number().int(),
  aspectRatio: z.enum(VideoAspectRatio),
  placement: z.enum(PublishPlacement),
  market: z.enum(PublishMarket),
  outputLanguage: z.enum(OutputLanguage),
  /** 内容风格与画面风格：预设名称或手动填写的文字；null 表示不指定，由 Agent 按平台习惯决定 */
  contentStyle: z.string().nullable(),
  visualStyle: z.string().nullable(),
  /** 关联的行业采集配置；为空时只按版位取通用画像与爆款规律 */
  topicId: z.uuid().nullable(),
  /** 所属工作空间的企业画像 id，历史数据允许为空 */
  enterpriseProfileId: z.uuid().nullable(),
  /** 创作模板；引入模板之前的历史任务为 trade_product */
  contentTemplate: z.enum(VideoContentTemplate),
  /** 外贸预设配置；自由创作的任务为 null */
  trade: VideoTradeOptionsSchema.nullable(),
  /** 创建时选用的角色（名称为创建时的快照）；旧版本服务端不返回 */
  characters: z.array(VideoGenerationCharacterSchema).optional(),
  title: z.string().nullable(),
  imageDescription: z.string().nullable(),
  script: z.string().nullable(),
  shots: z.array(VideoShotSchema),
  edit: VideoEditSchema.nullable().optional(),
  videoPrompt: z.string().nullable(),
  negativePrompt: z.string().nullable(),
  scriptEngine: z.string().nullable(),
  renderEngine: z.string().nullable(),
  /** 发布到平台时填写的视频描述 */
  publishCopy: z.string().nullable(),
  /** 推荐 Hashtag，均为 #正文 格式 */
  hashtags: z.array(z.string()),
  /** 创作依据；旧任务或 Agent 未给出时为 null */
  creativeBasis: VideoCreativeBasisSchema.nullable(),
  /** 写脚本时从知识库检索并参考的资料，顺序对应编号 [K1]… */
  citations: z.array(CitationSchema),
  /** 写脚本时参考的行业版位画像 [P1]；没有已审批的画像时为 null */
  personaCitation: CitationSchema.nullable(),
  /** 写脚本时参考的爆款规律总结 [T1]；没有已审批的总结时为 null */
  trendCitation: CitationSchema.nullable(),
  /** bot 对当前脚本的校验与评分表 */
  scriptReview: BotReviewSchema,
  /** 当前一轮生成前审核建议的处理状态；与评分表审核时间不一致或从未标记时为 null */
  scriptReviewSuggestions: VideoReviewSuggestionStatesSchema.nullable(),
  /** 最近一次写脚本时采用的已审批审核经验 [L1]…，生成前审核按同一批经验核对；没有时为空数组 */
  reviewLessons: VideoReviewLessonRefsSchema,
  /** 最近一次提交脚本校验或生成前审核的时间，页面据此计算审核已用时间；未提交时为 null，旧版本服务端不返回 */
  scriptReviewStartedAt: z.iso.datetime().nullable().optional(),
  /** 标明当前素材、分镜和提示词是否与已完成的生成前审核一致。 */
  productionReviewCurrent: z.boolean().optional(),
  /** 审核已完成但不再对应当前内容时的具体原因（如「首帧图已更换」「模型已更改」）；审核仍有效或从未审核时为空数组 */
  productionReviewStaleReasons: z.array(z.string()).optional(),
  /** 最近一次写脚本时采用的设置；旧任务为 null */
  scriptSettings: VideoScriptSettingsSchema.nullable().optional(),
  /** 最近一次审核后已执行的定向优化，原建议保留以便继续处理其他项。 */
  revisedTarget: z.enum(VideoRevisionTarget).optional(),
  /** 最近一次渲染出的成片 */
  renderId: z.uuid().nullable(),
  videoUrl: z.string().nullable(),
  /** 已提交的脚本或渲染次数，用于生成幂等的队列 jobId */
  attempt: z.number().int().min(0),
  /** 草稿版本号：脚本、分镜、提示词或镜头生成设置每变化一次加 1，保存草稿时据此防止覆盖；旧版本服务端不返回 */
  draftRevision: z.number().int().min(0).optional(),
  /** 由 bot 校验自动触发的脚本修订次数 */
  /** 当前选用的三视图设定图已人工确认；未确认时不能生成视频 */
  productViewsConfirmed: z.boolean(),
  /** 脚本或渲染正在队列中执行 */
  running: z.boolean(),
  /** 状态显示执行中，但队列中已没有对应任务（如服务重启），可以重新提交 */
  interrupted: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type VideoGeneration = z.infer<typeof VideoGenerationSchema>

/** 可进入的工作步骤、任务状态和标题或原始文案均在分页之前筛选。 */
export const VideoGenerationListQuerySchema = PaginationQuerySchema.extend({
  keyword: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
  readyFor: z.enum(VideoTaskDestination).optional(),
  status: z.enum(VideoGenerationStatus).optional(),
})
export type VideoGenerationListQuery = z.infer<typeof VideoGenerationListQuerySchema>

/** 只在外贸预设下有意义的字段；企业画像在自由创作时也可以指定 */
const TRADE_ONLY_FIELDS = [
  'contentDirection',
  'primaryFormat',
  'pace',
  'tone',
  'cameraMotion',
  'targetBuyer',
  'coreMessage',
  'ctaId',
] as const

/** 新建生成任务（multipart 表单字段；产品原图作为文件字段 image、首帧图作为文件字段 firstFrame 上传，文案与产品原图至少提供一项） */
export const CreateVideoGenerationRequestSchema = z
  .object({
    inputText: z.preprocess(
      emptyToUndefined,
      z.string().trim().max(VIDEO_MAX_INPUT_TEXT).optional(),
    ),
    durationSec: z.preprocess(
      emptyToUndefined,
      z.coerce
        .number()
        .int()
        .min(VIDEO_DURATION_MIN_SEC)
        .max(VIDEO_DURATION_MAX_SEC)
        .default(VIDEO_DEFAULT_DURATION_SEC),
    ),
    aspectRatio: z.preprocess(
      emptyToUndefined,
      z.enum(VideoAspectRatio).default(VIDEO_DEFAULT_ASPECT_RATIO),
    ),
    placement: z.preprocess(
      emptyToUndefined,
      z.enum(PublishPlacement).default(DEFAULT_PUBLISH_PLACEMENT),
    ),
    market: z.preprocess(emptyToUndefined, z.enum(PublishMarket).default(DEFAULT_PUBLISH_MARKET)),
    outputLanguage: z.preprocess(
      emptyToUndefined,
      z.enum(OutputLanguage).default(DEFAULT_OUTPUT_LANGUAGE),
    ),
    /** 内容风格与画面风格：可选 VIDEO_*_STYLE_PRESETS 中的预设，也可以手动填写；不填时不指定 */
    contentStyle: z.preprocess(emptyToUndefined, z.string().trim().max(VIDEO_MAX_STYLE).optional()),
    visualStyle: z.preprocess(emptyToUndefined, z.string().trim().max(VIDEO_MAX_STYLE).optional()),
    /** 当前工作空间中的行业采集配置 id */
    topicId: z.preprocess(emptyToUndefined, z.uuid().optional()),
    /** 默认是否生成画面原生声音；生成视频时还可以切换 */
    clipAudio: z.preprocess(parseMultipartBoolean, z.boolean().default(VIDEO_DEFAULT_CLIP_AUDIO)),
    /** 默认是否在成片中烧录字幕；生成视频时还可以切换 */
    captionsEnabled: z.preprocess(parseMultipartBoolean, z.boolean().default(true)),
    /** 企业画像 id，省略时沿用当前工作空间 */
    enterpriseProfileId: z.preprocess(emptyToUndefined, z.uuid().optional()),
    /** 创作模板；省略时按 resolveVideoContentTemplate 推断（有外贸预设为外贸产品，否则自由创作） */
    contentTemplate: z.preprocess(emptyToUndefined, z.enum(VideoContentTemplate).optional()),
    /** 外贸预设；传入后按预设结构、询盘动作与企业画像写脚本，下列外贸选项未填时取预设默认值 */
    presetId: z.preprocess(emptyToUndefined, z.enum(VideoTradePresetId).optional()),
    contentDirection: z.preprocess(emptyToUndefined, z.enum(VideoContentDirection).optional()),
    primaryFormat: z.preprocess(emptyToUndefined, z.enum(VideoPrimaryFormat).optional()),
    pace: z.preprocess(emptyToUndefined, z.enum(VideoPace).optional()),
    tone: z.preprocess(emptyToUndefined, z.enum(VideoTone).optional()),
    cameraMotion: z.preprocess(emptyToUndefined, z.enum(VideoCameraMotion).optional()),
    targetBuyer: z.preprocess(
      emptyToUndefined,
      z.string().trim().max(VIDEO_MAX_TARGET_BUYER).optional(),
    ),
    coreMessage: z.preprocess(
      emptyToUndefined,
      z.string().trim().max(VIDEO_MAX_CORE_MESSAGE).optional(),
    ),
    ctaId: z.preprocess(emptyToUndefined, z.enum(VideoInquiryCtaId).optional()),
    /** 选用的角色卡 id（最多 3 个，multipart 中用逗号分隔）：角色设定写进脚本提示词，图片在脚本完成后自动加为参考图并按名称绑定到分镜 */
    characterIds: VideoCharacterIdsSchema,
    /** 镜头生成方式、引导方式与模型在写脚本前确定，脚本按它们安排第一镜与分段；首帧模式需同时上传文件字段 firstFrame */
    clipSplitMode: z.preprocess(emptyToUndefined, z.enum(VideoClipSplitMode).optional()),
    clipGuideMode: z.preprocess(emptyToUndefined, z.enum(VideoClipGuideMode).optional()),
    clipModel: z.preprocess(emptyToUndefined, z.enum(VideoClipModel).optional()),
    /** 对话创建时确认的创意方向与补充要求，写进脚本提示词，重写脚本时保留 */
    creativeBrief: z.preprocess(
      emptyToUndefined,
      z.string().trim().max(VIDEO_MAX_CREATIVE_BRIEF).optional(),
    ),
  })
  .superRefine((value, ctx) => {
    if (value.contentTemplate === VideoContentTemplate.FREE && value.presetId) {
      ctx.addIssue({ code: 'custom', path: ['presetId'], message: '自由创作不使用外贸预设' })
    }
    if (value.presetId) return
    for (const key of TRADE_ONLY_FIELDS) {
      if (value[key] !== undefined) {
        ctx.addIssue({ code: 'custom', path: [key], message: '外贸选项需要先选择外贸预设' })
      }
    }
  })
export type CreateVideoGenerationRequest = z.infer<typeof CreateVideoGenerationRequestSchema>

/** 重新生成脚本 */
export const RegenerateVideoScriptRequestSchema = z.object({
  /** 旧客户端可以省略。页面提交时绑定本次加载的生成轮次。 */
  attempt: z.int().nonnegative().optional(),
  revisionNote: z.string().trim().max(VIDEO_MAX_REVISION_NOTE).optional(),
})
export type RegenerateVideoScriptRequest = z.infer<typeof RegenerateVideoScriptRequestSchema>

/** 定向修改要绑定当前任务和审核版本。分镜编号与审核意见中的 S1、S2 一致，从 1 开始。 */
export const VideoRevisionRequestSchema = z.strictObject({
  target: z.enum(VideoRevisionTarget),
  attempt: z.int().nonnegative(),
  reviewedAt: z.iso.datetime(),
  revisionNote: z.string().trim().min(1).max(VIDEO_MAX_TARGETED_REVISION_NOTE),
  shotNumbers: z
    .array(z.int().min(1).max(VIDEO_MAX_SHOTS))
    .min(1)
    .max(VIDEO_MAX_SHOTS)
    .refine(items => new Set(items).size === items.length, '镜头编号不能重复'),
  /** 本次优化依据的审核建议，提交成功时与优化一起标为已处理；必须属于 reviewedAt 对应的这一轮审核 */
  suggestionKeys: VideoReviewSuggestionKeysSchema.optional(),
})
export type VideoRevisionRequest = z.infer<typeof VideoRevisionRequestSchema>

/** 一份任务共享同名资源，避免不同镜头同一名称的配图与编辑器中显示的图片不一致。 */
const SubmittedShotsSchema = z
  .array(VideoShotSchema)
  .min(1)
  .max(VIDEO_MAX_SHOTS)
  .refine(shots => {
    const byName = new Map<string, VideoShotResource>()
    for (const shot of shots) {
      for (const resource of shot.resources ?? []) {
        const existing = byName.get(resource.name)
        if (
          existing &&
          (existing.imageId !== resource.imageId ||
            existing.kind !== resource.kind ||
            existing.fileName !== resource.fileName)
        )
          return false
        byName.set(resource.name, resource)
      }
    }
    return byName.size <= VIDEO_MAX_REFERENCE_IMAGES
  }, '任务关联资源数量超限，或同名资源的类型、图片、文件名不一致')

/** 渲染视频；可同时提交对脚本的修改，未提供的字段沿用当前脚本 */
export const RenderVideoRequestSchema = z.object({
  parallelism: z.int().min(1).max(3).optional(),
  /** 空对象表示沿用当前字幕和原声配置自动合成。 */
  autoEdit: VideoFinishSchema.optional(),
  /** 旧客户端可以省略。页面提交时绑定本次加载的生成轮次。 */
  attempt: z.int().nonnegative().optional(),
  /** 页面加载时的草稿版本号；提供时必须与当前版本一致，旧客户端可以省略。 */
  draftRevision: z.int().nonnegative().optional(),
  /** 已确认可新提交的镜头下标。空数组只允许复用或核对已有任务，旧版可不传。 */
  approvedNewShotIndices: z
    .array(
      z
        .int()
        .min(WHOLE_VIDEO_SHOT_INDEX)
        .max(VIDEO_MAX_SHOTS - 1),
    )
    .max(VIDEO_MAX_SHOTS)
    .refine(indices => new Set(indices).size === indices.length, '镜头编号不能重复')
    .refine(
      indices => indices.length <= 1 || !indices.includes(WHOLE_VIDEO_SHOT_INDEX),
      '不能同时确认整段和分镜',
    )
    .optional(),
  /** 明确重新生成的素材 id；会再次调用付费服务，其余素材继续复用 */
  regenerateClipIds: z.array(z.uuid()).max(VIDEO_MAX_SHOTS).optional(),
  /** 镜头生成画质与模型，未传时沿用任务设置；改变后新素材按新规格计费生成 */
  clipResolution: z.enum(VideoClipResolution).optional(),
  clipModel: z.enum(VideoClipModel).optional(),
  /** 生成方式与引导方式，未传时沿用任务设置；首帧模式需要先上传首帧图 */
  clipSplitMode: z.enum(VideoClipSplitMode).optional(),
  clipGuideMode: z.enum(VideoClipGuideMode).optional(),
  /** 是否生成原生声音，未传时沿用任务设置；改变后按新设置生成新素材（同设置的已有素材继续复用） */
  clipAudio: z.boolean().optional(),
  /** 是否烧录字幕，未传时沿用任务设置；只影响合成，已有镜头素材继续复用、不重新计费 */
  captionsEnabled: z.boolean().optional(),
  title: z.string().trim().min(1).max(VIDEO_MAX_TITLE).optional(),
  script: z.string().trim().min(1).max(VIDEO_MAX_SCRIPT).optional(),
  shots: SubmittedShotsSchema.optional(),
  videoPrompt: z.string().trim().min(1).max(VIDEO_MAX_PROMPT).optional(),
  negativePrompt: z.string().trim().max(VIDEO_MAX_NEGATIVE_PROMPT).optional(),
  /** 用户已确认在未审核、审核已过期或审核未通过时仍然生成 */
  skipReview: z.boolean().optional(),
})
export type RenderVideoRequest = z.infer<typeof RenderVideoRequestSchema>

/** 保存待生成的脚本与镜头选项并送审，不包含付费重做指令。 */
export const ProductionReviewRequestSchema = RenderVideoRequestSchema.omit({
  parallelism: true,
  autoEdit: true,
  regenerateClipIds: true,
  approvedNewShotIndices: true,
  skipReview: true,
})
  .extend({ attempt: z.number().int().nonnegative() })
  .strict()
export type ProductionReviewRequest = z.infer<typeof ProductionReviewRequestSchema>

/** 生成前预检：按页面当前草稿（未保存的修改也算）检查分段限制与首帧冲突，不送审、不保存 */
export const ProductionCheckRequestSchema = ProductionReviewRequestSchema.partial({ attempt: true })
export type ProductionCheckRequest = z.infer<typeof ProductionCheckRequestSchema>

export const ProductionCheckIssueSchema = z.object({
  severity: z.enum(ProductionCheckSeverity),
  message: z.string(),
  /** 涉及的分镜下标（从 0 开始）；与具体分镜无关时省略 */
  shotIndices: z.array(z.int().min(0)).optional(),
})
export type ProductionCheckIssue = z.infer<typeof ProductionCheckIssueSchema>

export const ProductionCheckResultSchema = z.object({
  issues: z.array(ProductionCheckIssueSchema),
})
export type ProductionCheckResult = z.infer<typeof ProductionCheckResultSchema>

/** 修改发布文案与推荐 Hashtag；不影响脚本与成片，未提供的字段保持不变 */
export const UpdateVideoPublishCopyRequestSchema = z
  .object({
    publishCopy: z.string().trim().max(VIDEO_MAX_PUBLISH_COPY).optional(),
    hashtags: hashtagList(VIDEO_MAX_HASHTAGS).optional(),
  })
  .refine(value => value.publishCopy !== undefined || value.hashtags !== undefined, {
    message: '至少修改发布文案或 Hashtag 中的一项',
  })
export type UpdateVideoPublishCopyRequest = z.infer<typeof UpdateVideoPublishCopyRequestSchema>

/** 成片 */
export const VideoRenderSchema = z.object({
  id: z.uuid(),
  source: z.enum(VideoRenderSource),
  generationId: z.uuid().nullable(),
  title: z.string().nullable(),
  topic: z.string().nullable(),
  contentType: z.string(),
  bytes: z.number().int().min(0),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  renderEngine: z.string().nullable(),
  mediaUrl: z.string(),
  ratingCount: z.number().int().min(0),
  lastRatedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
})
export type VideoRender = z.infer<typeof VideoRenderSchema>

/** 上传成片（multipart 表单字段；视频作为文件字段 file 上传，相同内容只登记一次） */
export const UploadVideoRenderRequestSchema = z.object({
  title: z.preprocess(emptyToUndefined, z.string().trim().max(VIDEO_MAX_RENDER_META).optional()),
  topic: z.preprocess(emptyToUndefined, z.string().trim().max(VIDEO_MAX_RENDER_META).optional()),
})
export type UploadVideoRenderRequest = z.infer<typeof UploadVideoRenderRequestSchema>

/** 上传结果；created=false 表示相同内容的成片已存在 */
export const UploadVideoRenderResultSchema = z.object({
  render: VideoRenderSchema,
  created: z.boolean(),
})
export type UploadVideoRenderResult = z.infer<typeof UploadVideoRenderResultSchema>

const scoreSchema = z.number().int().min(RATING_MIN_SCORE).max(RATING_MAX_SCORE)

/** 5 个维度的评分，每项 1–5 的整数 */
const VideoRatingScoresSchema = z.strictObject({
  [RatingCriterionKey.HOOK]: scoreSchema,
  [RatingCriterionKey.SCRIPT]: scoreSchema,
  [RatingCriterionKey.VISUAL]: scoreSchema,
  [RatingCriterionKey.AUDIO]: scoreSchema,
  [RatingCriterionKey.PACING]: scoreSchema,
})
export type VideoRatingScores = z.infer<typeof VideoRatingScoresSchema>

/** 提交评分；同一评分人对同一成片只保留一条，再次提交会覆盖 */
export const UpsertVideoRatingRequestSchema = z.object({
  renderId: z.uuid(),
  scores: VideoRatingScoresSchema,
  tags: z
    .array(z.string().trim().max(RATING_MAX_TAG_LENGTH))
    .default([])
    .transform(tags => [...new Set(tags.filter(Boolean))])
    .pipe(z.array(z.string()).max(RATING_MAX_TAGS)),
  comment: z
    .string()
    .trim()
    .max(RATING_MAX_COMMENT)
    .optional()
    .transform(v => v || undefined),
  raterId: z.string().trim().min(1).max(RATING_MAX_RATER_ID).default(RATING_DEFAULT_RATER_ID),
})
export type UpsertVideoRatingRequest = z.infer<typeof UpsertVideoRatingRequestSchema>

/** 评分记录 */
export const VideoRatingSchema = z.object({
  id: z.uuid(),
  renderId: z.uuid(),
  raterId: z.string(),
  scores: VideoRatingScoresSchema,
  tags: z.array(z.string()),
  comment: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type VideoRating = z.infer<typeof VideoRatingSchema>

/** 提交评分结果；created=false 表示覆盖了该评分人已有的评分 */
export const UpsertVideoRatingResultSchema = z.object({
  rating: VideoRatingSchema,
  created: z.boolean(),
})
export type UpsertVideoRatingResult = z.infer<typeof UpsertVideoRatingResultSchema>

/** 评分列表查询 */
export const VideoRatingListQuerySchema = PaginationQuerySchema.extend({
  renderId: z.uuid().optional(),
  raterId: z.string().trim().min(1).max(RATING_MAX_RATER_ID).optional(),
})
export type VideoRatingListQuery = z.infer<typeof VideoRatingListQuerySchema>

/** 评分汇总查询：按成片和/或时间范围（按评分创建时间）过滤 */
export const VideoRatingSummaryQuerySchema = z
  .object({
    renderId: z.uuid().optional(),
    since: z.iso.datetime({ offset: true }).optional(),
    until: z.iso.datetime({ offset: true }).optional(),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(RATING_SUMMARY_MAX_LIMIT)
      .default(RATING_SUMMARY_DEFAULT_LIMIT),
  })
  .refine(q => !q.since || !q.until || Date.parse(q.since) <= Date.parse(q.until), {
    message: 'since 不能晚于 until',
    path: ['since'],
  })
export type VideoRatingSummaryQuery = z.infer<typeof VideoRatingSummaryQuerySchema>

const criterionHighlightSchema = z.object({
  key: z.enum(RatingCriterionKey),
  label: z.string(),
  average: z.number(),
})

/** 评分汇总：各维度均分与分布、最强与最弱维度、高频标签、近期评语 */
export const VideoRatingSummarySchema = z.object({
  render: z
    .object({ id: z.uuid(), title: z.string().nullable(), topic: z.string().nullable() })
    .nullable(),
  count: z.number().int().min(0),
  criteria: z.array(
    z.object({
      key: z.enum(RatingCriterionKey),
      label: z.string(),
      count: z.number().int().min(0),
      average: z.number().nullable(),
      /** 1–5 分各自的评分次数 */
      distribution: z.record(z.enum(['1', '2', '3', '4', '5']), z.number().int().min(0)),
    }),
  ),
  weakest: criterionHighlightSchema.nullable(),
  strongest: criterionHighlightSchema.nullable(),
  topTags: z.array(z.object({ tag: z.string(), count: z.number().int().min(1) })),
  recentComments: z.array(z.object({ comment: z.string(), createdAt: z.iso.datetime() })),
})
export type VideoRatingSummary = z.infer<typeof VideoRatingSummarySchema>

/** 视频工作室运行信息：当前使用的脚本与渲染引擎（由后端配置决定） */
export const VideoStudioMetaSchema = z.object({
  narrationAvailable: z.boolean().optional(),
  /** 镜头生成引擎及其默认画质与模型；未配置时为 null */
  clipEngine: z
    .object({
      id: z.string(),
      label: z.string(),
      defaultResolution: z.enum(VideoClipResolution).optional(),
      defaultModel: z.enum(VideoClipModel).optional(),
    })
    .nullable()
    .optional(),
  scriptEngine: z.object({ id: z.string(), label: z.string() }),
  renderEngine: z.object({ id: z.string(), label: z.string() }),
  /** 发布到社媒平台使用的适配器；mock 时不会真正发布，数据为模拟 */
  publisherEngine: z.object({ id: z.string(), label: z.string() }),
})
export type VideoStudioMeta = z.infer<typeof VideoStudioMetaSchema>
