/**
 * @file 视频分析 schema
 * @description 定义参考/竞品视频分析任务、Agent 输出的结构化分析结果（产品、剧本、分镜三个维度 + 10–20 个内容标签）与上传请求；分析异步执行，客户端轮询状态，分析结果经 bot 校验后进入入库审批。
 */
import { z } from 'zod'
import {
  VIDEO_ANALYSIS_MAX_NOTE,
  VIDEO_ANALYSIS_MAX_SEGMENTS,
  VIDEO_ANALYSIS_MAX_SHOTS,
  VIDEO_ANALYSIS_TAG_MAX_LENGTH,
  VIDEO_ANALYSIS_TAGS_MAX,
  VIDEO_ANALYSIS_TAGS_MIN,
  VIDEO_MAX_RENDER_META,
} from '../constants/video-studio.constants'
import { VideoAnalysisStatus } from '../enums/video-analysis.enum'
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

/** Agent 输出的分析结果：按产品、剧本、分镜三个维度组织，并归纳内容标签 */
export const VideoAnalysisResultSchema = z.object({
  summary: text(2000),
  product: VideoAnalysisProductSchema,
  script: VideoAnalysisScriptSchema,
  storyboard: VideoAnalysisStoryboardSchema,
  /** 描述视频内容的简体中文短标签 */
  tags: z
    .array(text(VIDEO_ANALYSIS_TAG_MAX_LENGTH))
    .min(VIDEO_ANALYSIS_TAGS_MIN)
    .max(VIDEO_ANALYSIS_TAGS_MAX),
  /** 可以借鉴的做法 */
  takeaways: textList(10, 500).min(1),
  /** 不建议照搬的地方或风险 */
  risks: textList(10, 500),
})
export type VideoAnalysisResult = z.infer<typeof VideoAnalysisResultSchema>

/** 视频分析任务 */
export const VideoAnalysisSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  sourceUrl: z.string().nullable(),
  note: z.string().nullable(),
  mediaUrl: z.string(),
  contentType: z.string(),
  bytes: z.number().int().min(0),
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
})
export type CreateVideoAnalysisRequest = z.infer<typeof CreateVideoAnalysisRequestSchema>

/** 视频分析列表查询 */
export const VideoAnalysisListQuerySchema = PaginationQuerySchema.extend({
  status: z.enum(VideoAnalysisStatus).optional(),
})
export type VideoAnalysisListQuery = z.infer<typeof VideoAnalysisListQuerySchema>
