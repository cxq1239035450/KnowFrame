/**
 * @file 视频分析 schema
 * @description 定义参考/竞品视频分析任务、Agent 输出的结构化分析结果（剧本、运镜、产品三个主维度与分镜，按需分析的补充维度及其突出程度，10–20 个内容标签）、爆款内容的平台数据参考，以及上传与按链接新建分析的请求；分析异步执行，客户端轮询状态，分析结果经 bot 校验后进入入库审批。早期的分析结果没有运镜与补充维度，解析时补为 null 与空数组。
 */
import { z } from 'zod'
import {
  SOCIAL_CONTENT_TAGS_MAX,
  SOCIAL_MAX_HASHTAGS,
  SOCIAL_VIDEO_MAX_SAMPLE_COMMENTS,
} from '../constants/intel.constants'
import {
  ALL_VIDEO_ANALYSIS_ASPECTS,
  VIDEO_ANALYSIS_MAX_SOCIAL_IDS,
} from '../constants/video-analysis.constants'
import {
  VIDEO_ANALYSIS_MAX_NOTE,
  VIDEO_ANALYSIS_MAX_SEGMENTS,
  VIDEO_ANALYSIS_MAX_SHOTS,
  VIDEO_ANALYSIS_TAG_MAX_LENGTH,
  VIDEO_ANALYSIS_TAGS_MAX,
  VIDEO_ANALYSIS_TAGS_MIN,
  VIDEO_MAX_RENDER_META,
} from '../constants/video-studio.constants'
import { SocialPlacement, SocialPlatform } from '../enums/intel.enum'
import {
  AspectProminence,
  VideoAnalysisAspect,
  VideoAnalysisOrigin,
  VideoAnalysisStatus,
} from '../enums/video-analysis.enum'
import { BotReviewSchema } from './bot-review.schema'
import { PaginationQuerySchema } from './common.schema'
const emptyToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value

const text = (max: number) => z.string().min(1).max(max)
const nullableText = (max: number) => text(max).nullable()
const textList = (maxItems: number, max: number) => z.array(text(max)).max(maxItems)

const timeRange = {
  startSec: z.number().min(0),
  endSec: z.number().positive(),
}

/** 补充维度列表：去重并按固定顺序排列 */
export const videoAnalysisAspectList = () =>
  z
    .array(z.enum(VideoAnalysisAspect))
    .transform(values => ALL_VIDEO_ANALYSIS_ASPECTS.filter(aspect => values.includes(aspect)))

/** multipart 表单中的补充维度：逗号分隔；不传表示全部分析，传空字符串表示不分析补充维度 */
const formAspectList = z.preprocess(
  value =>
    typeof value === 'string'
      ? value
          .split(',')
          .map(item => item.trim())
          .filter(Boolean)
      : value,
  videoAnalysisAspectList().default([...ALL_VIDEO_ANALYSIS_ASPECTS]),
)
/** 产品维度：卖的是什么、怎么呈现、卖给谁 */
export const VideoAnalysisProductSchema = z.object({
  /** 视频中是否出现明确的产品；为 false 时名称、品类为 null，卖点为空 */
  present: z.boolean(),
  /** 产品名称（品牌、型号），看不出时为 null */
  name: nullableText(200),
  category: nullableText(200),
  /** 视频传达的核心卖点 */
  sellingPoints: textList(10, 300),
  /** 产品如何呈现：出现时机、展示方式、演示与对比 */
  presentation: text(1000),
  /** 使用场景 */
  scenarios: text(1000),
  /** 目标人群与投放场景 */
  audience: text(1000),
})
export type VideoAnalysisProduct = z.infer<typeof VideoAnalysisProductSchema>

/** 剧本中的一段及其作用 */
export const VideoAnalysisSegmentSchema = z.object({
  ...timeRange,
  /** 这一段的作用，如“开场钩子”“痛点”“卖点”“行动引导” */
  purpose: text(200),
  description: text(1000),
})
export type VideoAnalysisSegment = z.infer<typeof VideoAnalysisSegmentSchema>

/** 剧本维度：主题、钩子、叙事结构、口播文案与行动引导 */
export const VideoAnalysisScriptSchema = z.object({
  /** 主题与核心信息 */
  theme: text(1000),
  /** 开场（约前 3 秒）如何抓住注意力 */
  hook: z.object({
    description: text(1000),
    techniques: textList(10, 200),
  }),
  /** 叙事结构，按时间顺序 */
  structure: z.array(VideoAnalysisSegmentSchema).min(1).max(VIDEO_ANALYSIS_MAX_SEGMENTS),
  /** 口播与文案要点 */
  copywriting: text(2000),
  /** 行动引导，没有时为 null */
  callToAction: nullableText(500),
})
export type VideoAnalysisScript = z.infer<typeof VideoAnalysisScriptSchema>

/** 分镜中的一个镜头（根据关键帧推断） */
export const VideoAnalysisShotSchema = z.object({
  ...timeRange,
  /** 景别：特写、近景、中景、全景、远景等 */
  shotSize: text(50),
  /** 运镜：固定、推、拉、摇、移、跟、手持等 */
  camera: text(100),
  /** 画面内容 */
  visual: text(500),
  /** 画面中的字幕或推断的口播，没有时为 null */
  caption: nullableText(500),
  /** 切到下一个镜头的转场，没有或看不出时为 null */
  transition: nullableText(100),
})
export type VideoAnalysisShot = z.infer<typeof VideoAnalysisShotSchema>

/** 分镜维度：逐镜头列表与整体的画面、声音、节奏 */
export const VideoAnalysisStoryboardSchema = z.object({
  shots: z.array(VideoAnalysisShotSchema).min(1).max(VIDEO_ANALYSIS_MAX_SHOTS),
  /** 画面风格：构图、色调、字幕样式与位置 */
  style: text(2000),
  /** 配音、音乐与音效（只看关键帧，属于推断） */
  audio: text(2000),
  /** 节奏与剪辑频率 */
  pacing: text(2000),
})
export type VideoAnalysisStoryboard = z.infer<typeof VideoAnalysisStoryboardSchema>

/** 运镜手法：名称、出现位置与作用 */
export const VideoAnalysisCameraTechniqueSchema = z.object({
  /** 如推、拉、摇、移、跟、环绕、甩镜、手持晃动、固定机位 */
  name: text(50),
  /** 出现在哪些镜头或时间段，起什么作用 */
  usage: text(500),
})
export type VideoAnalysisCameraTechnique = z.infer<typeof VideoAnalysisCameraTechniqueSchema>

/** 运镜维度：整体镜头语言；逐镜头的景别、运镜与转场在分镜中 */
export const VideoAnalysisCameraWorkSchema = z.object({
  /** 整体运镜风格与效果 */
  summary: text(2000),
  /** 拍摄方式：手持、稳定器、固定机位、第一人称、屏幕录制等 */
  shooting: text(1000),
  techniques: z.array(VideoAnalysisCameraTechniqueSchema).max(10),
})
export type VideoAnalysisCameraWork = z.infer<typeof VideoAnalysisCameraWorkSchema>

/** 一个补充维度的分析结果 */
export const VideoAnalysisAspectInsightSchema = z.object({
  aspect: z.enum(VideoAnalysisAspect),
  /** 这个维度在这条视频中是否突出；high 表示是主要亮点 */
  prominence: z.enum(AspectProminence),
  summary: text(1000),
  points: textList(8, 300),
})
export type VideoAnalysisAspectInsight = z.infer<typeof VideoAnalysisAspectInsightSchema>
/** 分析结果：剧本、运镜、产品为主维度，分镜是逐镜头明细，补充维度按分析时的选择输出，并归纳内容标签 */
export const VideoAnalysisResultSchema = z.object({
  summary: text(2000),
  product: VideoAnalysisProductSchema,
  script: VideoAnalysisScriptSchema,
  /** 早期的分析结果没有运镜维度，为 null */
  cameraWork: VideoAnalysisCameraWorkSchema.nullable().default(null),
  storyboard: VideoAnalysisStoryboardSchema,
  /** 只包含分析时选择的补充维度，每个维度最多一条；早期的分析结果为空 */
  aspects: z
    .array(VideoAnalysisAspectInsightSchema)
    .max(ALL_VIDEO_ANALYSIS_ASPECTS.length)
    .default([]),
  /** 描述视频内容的简体中文短标签 */
  tags: z
    .array(text(VIDEO_ANALYSIS_TAG_MAX_LENGTH))
    .min(VIDEO_ANALYSIS_TAGS_MIN)
    .max(VIDEO_ANALYSIS_TAGS_MAX),
  /** 可复刻要点：照着拍时具体怎么做 */
  takeaways: textList(10, 500).min(1),
  /** 不建议照搬的地方或风险 */
  risks: textList(10, 500),
})
export type VideoAnalysisResult = z.infer<typeof VideoAnalysisResultSchema>
/** 数据库中保存的分析结果：早期记录可能缺少运镜与补充维度 */
export type StoredVideoAnalysisResult = z.input<typeof VideoAnalysisResultSchema>

/** 爆款内容的平台数据，按链接分析爆款内容时随任务保存，作为“爆款因素”等维度的依据 */
export const VideoAnalysisReferenceSchema = z.object({
  platform: z.enum(SocialPlatform),
  placement: z.enum(SocialPlacement),
  accountName: z.string().max(200),
  publishedAt: z.iso.datetime().nullable(),
  views: z.number().int().min(0).nullable(),
  likes: z.number().int().min(0).nullable(),
  comments: z.number().int().min(0).nullable(),
  shares: z.number().int().min(0).nullable(),
  hookSummary: z.string().max(2000),
  popularityReason: z.string().max(5000),
  description: z.string().max(5000),
  hashtags: z.array(z.string().max(200)).max(SOCIAL_MAX_HASHTAGS),
  contentTags: z.array(z.string().max(100)).max(SOCIAL_CONTENT_TAGS_MAX),
  sampleComments: z.array(z.string().max(2000)).max(SOCIAL_VIDEO_MAX_SAMPLE_COMMENTS),
})
export type VideoAnalysisReference = z.infer<typeof VideoAnalysisReferenceSchema>

/** 视频分析任务 */
export const VideoAnalysisSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  sourceUrl: z.string().nullable(),
  note: z.string().nullable(),
  origin: z.enum(VideoAnalysisOrigin),
  /** 来自爆款内容时对应的内容 id */
  socialVideoId: z.uuid().nullable(),
  /** 所属工作空间的企业画像 id，历史数据允许为空 */
  profileId: z.uuid().nullable(),
  /** 分析时选择的补充维度 */
  aspects: z.array(z.enum(VideoAnalysisAspect)),
  /** 爆款内容的平台数据；上传或普通链接为 null */
  reference: VideoAnalysisReferenceSchema.nullable(),
  /** 按链接分析时视频下载完成前为 null */
  mediaUrl: z.string().nullable(),
  /** 视频是模拟下载的样例视频，与链接中的视频无关，分析结果不可参考 */
  mediaSimulated: z.boolean(),
  contentType: z.string().nullable(),
  bytes: z.number().int().min(0).nullable(),
  /** Agent 查看的关键帧数，分析完成前为 null */
  frameCount: z.number().int().min(0).nullable(),
  durationSec: z.number().nullable(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  status: z.enum(VideoAnalysisStatus),
  error: z.string().nullable(),
  engine: z.string().nullable(),
  result: VideoAnalysisResultSchema.nullable(),
  review: BotReviewSchema,
  /** 提交入库审批后生成的候选 */
  candidateId: z.uuid().nullable(),
  /** 已提交的分析次数，用于生成幂等的队列 jobId */
  attempt: z.number().int().min(0),
  /** 分析正在队列中执行 */
  running: z.boolean(),
  /** 状态显示分析中，但队列中已没有对应任务（如服务重启），可以重新分析 */
  interrupted: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type VideoAnalysis = z.infer<typeof VideoAnalysisSchema>

/** 新建视频分析（multipart 表单字段；视频作为文件字段 file 上传） */
export const CreateVideoAnalysisRequestSchema = z.object({
  title: z.preprocess(emptyToUndefined, z.string().trim().max(VIDEO_MAX_RENDER_META).optional()),
  sourceUrl: z.preprocess(emptyToUndefined, z.url().max(2000).optional()),
  /** 分析时的关注点，如“重点看开头和字幕” */
  note: z.preprocess(emptyToUndefined, z.string().trim().max(VIDEO_ANALYSIS_MAX_NOTE).optional()),
  aspects: formAspectList,
  /** 企业画像 id，省略时沿用当前工作空间 */
  profileId: z.preprocess(emptyToUndefined, z.uuid().optional()),
})
export type CreateVideoAnalysisRequest = z.infer<typeof CreateVideoAnalysisRequestSchema>

/** 按链接新建视频分析：服务端下载视频后再分析；带 socialVideoId 时同一条爆款内容只保留一个分析任务 */
export const CreateVideoAnalysisLinkRequestSchema = z.object({
  url: z.url({ protocol: /^https?$/ }).max(2000),
  title: z.preprocess(emptyToUndefined, z.string().trim().max(VIDEO_MAX_RENDER_META).optional()),
  note: z.preprocess(emptyToUndefined, z.string().trim().max(VIDEO_ANALYSIS_MAX_NOTE).optional()),
  aspects: videoAnalysisAspectList().default([...ALL_VIDEO_ANALYSIS_ASPECTS]),
  socialVideoId: z.uuid().optional(),
  reference: VideoAnalysisReferenceSchema.optional(),
  /** 企业画像 id，省略时沿用当前工作空间 */
  profileId: z.uuid().optional(),
})
export type CreateVideoAnalysisLinkRequest = z.infer<typeof CreateVideoAnalysisLinkRequestSchema>

/** 视频分析列表查询 */
export const VideoAnalysisListQuerySchema = PaginationQuerySchema.extend({
  status: z.enum(VideoAnalysisStatus).optional(),
  origin: z.enum(VideoAnalysisOrigin).optional(),
  /** 逗号分隔的爆款内容 id，查询这些内容的分析任务 */
  socialVideoIds: z.preprocess(
    value =>
      typeof value === 'string'
        ? value
            .split(',')
            .map(item => item.trim())
            .filter(Boolean)
        : value,
    z.array(z.uuid()).min(1).max(VIDEO_ANALYSIS_MAX_SOCIAL_IDS).optional(),
  ),
})
export type VideoAnalysisListQuery = z.infer<typeof VideoAnalysisListQuerySchema>
