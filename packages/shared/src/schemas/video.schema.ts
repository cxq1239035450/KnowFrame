/**
 * @file 视频 schema
 * @description 定义分镜、质检报告与成片交付物的数据结构；作品归档入库与 Wiki 发布以此为输入（目前没有生成交付物的流程调用它们）。
 */
import { z } from 'zod'
import { QcIssueType } from '../enums/video.enum'
import { CitationSchema } from './knowledge.schema'

/** 分镜中的单个镜头 */
export const StoryboardSceneSchema = z.object({
  index: z.number().int().min(0),
  description: z.string(),
  narration: z.string(),
  durationSec: z.number().positive(),
})
export type StoryboardScene = z.infer<typeof StoryboardSceneSchema>

/** 质检问题 */
export const QcIssueSchema = z.object({
  type: z.enum(QcIssueType),
  /** 问题出现的时间码，格式 HH:MM:SS */
  timecode: z.string().regex(/^\d{2}:\d{2}:\d{2}$/),
  description: z.string(),
})
export type QcIssue = z.infer<typeof QcIssueSchema>

/** 质检报告 */
export const QcReportSchema = z.object({
  /** 0~100 分 */
  score: z.number().min(0).max(100),
  passed: z.boolean(),
  issues: z.array(QcIssueSchema),
})
export type QcReport = z.infer<typeof QcReportSchema>

/** 成片交付物 */
export const VideoDeliverableSchema = z.object({
  script: z.string(),
  storyboard: z.array(StoryboardSceneSchema),
  /** 各镜头素材在存储中的 key */
  shotKeys: z.array(z.string()),
  voiceoverKey: z.string(),
  subtitles: z.string(),
  /** 合成后成片在存储中的 key */
  videoKey: z.string(),
  qc: QcReportSchema,
  /** 制作时使用的资料引用 */
  citations: z.array(CitationSchema),
})
export type VideoDeliverable = z.infer<typeof VideoDeliverableSchema>
