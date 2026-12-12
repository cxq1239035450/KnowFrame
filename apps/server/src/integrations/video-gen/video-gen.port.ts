/**
 * @file 异步视频素材生成接口
 * @description 业务模块持久化请求快照与任务引用；适配器负责提交、核对状态与下载，禁止隐式重提付费任务。画质与模型由调用方按任务选择，未选择时使用适配器默认值；audio 为 true 时生成画面原生声音，快照只在开启时记录该字段（缺省即静音，旧快照哈希不变）；带首帧图片时为图生视频、带参考图时为参考图生视频（两者互斥），快照只记录图片位置与哈希，字节在提交时由调用方另行提供。
 */
import { z } from 'zod'
import {
  VideoAspectRatio,
  VideoClipModel,
  VideoClipResolution,
  VideoClipStatus,
} from '@knowframe/shared'
import type { EngineInfo } from '../integration.types'

export const VIDEO_GEN_PORT = Symbol('VIDEO_GEN_PORT')
/** 快照中的图片：只记录存储位置与内容哈希 */
export const VideoGenImageRefSchema = z.object({
  key: z.string().min(1).max(300),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  extension: z.enum(['png', 'jpg', 'webp']),
})
export type VideoGenImageRef = z.infer<typeof VideoGenImageRefSchema>

const VideoGenInputObjectSchema = z.object({
  description: z.string().trim().min(1).max(12000),
  durationSec: z.number().int().min(2).max(45),
  aspectRatio: z.enum(VideoAspectRatio),
  resolution: z.enum(VideoClipResolution).optional(),
  model: z.enum(VideoClipModel).optional(),
  /** 是否生成画面原生声音（环境声、动作声）；缺省等同 false */
  audio: z.boolean().optional(),
  /** 图生视频的首帧图片 */
  firstFrame: VideoGenImageRefSchema.optional(),
  /** 参考图生视频的参考图，顺序对应提示词中的 图1、图2… */
  references: z.array(VideoGenImageRefSchema).min(1).max(50).optional(),
})

const exclusiveGuides = (input: { firstFrame?: unknown; references?: unknown }): boolean =>
  !(input.firstFrame && input.references)
const EXCLUSIVE_GUIDES_ERROR = { message: '首帧图与参考图不能同时使用', path: ['references'] }

export const VideoGenInputSchema = VideoGenInputObjectSchema.refine(
  exclusiveGuides,
  EXCLUSIVE_GUIDES_ERROR,
)
export type VideoGenInput = z.infer<typeof VideoGenInputSchema>
export const VideoGenRequestSchema = VideoGenInputObjectSchema.extend({
  provider: z.enum(['mock', 'comfyui']),
  endpoint: z.string(),
  workflowVersion: z.string(),
}).refine(exclusiveGuides, EXCLUSIVE_GUIDES_ERROR)
export type VideoGenRequest = z.infer<typeof VideoGenRequestSchema>

/** 结果保存方式升级不改变生成内容；返回可复用的旧快照，不修改已提交任务。 */
export function compatibleVideoGenRequests(request: VideoGenRequest): VideoGenRequest[] {
  return request.provider === 'comfyui' && request.workflowVersion === 'happywan-t2v-v2'
    ? [request, { ...request, workflowVersion: 'happywan-t2v-v1' }]
    : [request]
}

export interface VideoGenSpec {
  resolution: VideoClipResolution
  model: VideoClipModel
}

/** 旧快照未记录分辨率时按 720P、未记录模型时按 happywan 生成，恢复与展示须沿用 */
export function resolveVideoGenSpec(
  input: Pick<VideoGenInput, 'resolution' | 'model'>,
): VideoGenSpec {
  return {
    resolution: input.resolution ?? VideoClipResolution.P720,
    model: input.model ?? VideoClipModel.HAPPYWAN,
  }
}

export function describeVideoGenRequest(request: VideoGenRequest): VideoGenSpec | null {
  return request.provider === 'mock' ? null : resolveVideoGenSpec(request)
}

export interface VideoGenAssets {
  firstFrame?: Buffer
  /** 与快照 references 同序的图片字节 */
  references?: Buffer[]
}

export interface VideoGenStatus {
  status:
    | typeof VideoClipStatus.RUNNING
    | typeof VideoClipStatus.GENERATED
    | typeof VideoClipStatus.FAILED
    | typeof VideoClipStatus.UNKNOWN
  providerTaskId?: string
  error?: string
}
export interface VideoGenPort {
  readonly engine: EngineInfo
  /** 未按任务选择时使用的画质与模型；mock 为 null */
  readonly defaults: VideoGenSpec | null
  prepare(input: VideoGenInput): VideoGenRequest
  /** 请求带首帧或参考图时，assets 中必须是与快照哈希一致的图片字节 */
  submit(request: VideoGenRequest, requestId: string, assets?: VideoGenAssets): Promise<string>
  findSubmission(request: VideoGenRequest, requestId: string): Promise<string | null>
  getStatus(request: VideoGenRequest, externalId: string): Promise<VideoGenStatus>
  getResult(request: VideoGenRequest, externalId: string): Promise<Buffer>
}
