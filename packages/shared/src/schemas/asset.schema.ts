/**
 * @file 素材库 schema
 * @description 定义工作空间素材库的素材结构、列表查询（按类型筛选，默认只列图片）、图片与背景音乐的上传表单字段、修改请求，以及从生成任务的参考图、三视图手动存入素材库和从素材库添加参考图的请求与结果。不暴露存储路径。
 */
import { z } from 'zod'
import {
  ASSET_MAX_DESCRIPTION,
  ASSET_MAX_LICENSE_NOTE,
  ASSET_MAX_NAME,
  ASSET_MAX_TAG,
  ASSET_MAX_TAGS,
} from '../constants/asset.constants'
import { AssetAuthenticity, AssetKind, AssetSource, AssetStatus } from '../enums/asset.enum'
import { VideoReferenceRole } from '../enums/video-reference.enum'
import { PaginationQuerySchema, pageResultSchema } from './common.schema'
import { VideoReferenceImageNameSchema } from './video-reference.schema'

const singleLine = /^[^\r\n\t]*$/

export const AssetNameSchema = z.string().trim().min(1).max(ASSET_MAX_NAME).regex(singleLine)
export const AssetDescriptionSchema = z.string().trim().max(ASSET_MAX_DESCRIPTION)
/** 背景音乐的授权说明或来源（如曲库名称与授权编号），音频必填 */
export const AssetLicenseNoteSchema = z.string().trim().min(1).max(ASSET_MAX_LICENSE_NOTE)

/** 单个标签：不含逗号、井号与空白分隔以外的控制字符，用于筛选 */
export const AssetTagSchema = z
  .string()
  .trim()
  .min(1)
  .max(ASSET_MAX_TAG)
  .regex(/^[^,，#\r\n\t]+$/)

/** 标签去重后保留原顺序 */
export const AssetTagsSchema = z
  .array(AssetTagSchema)
  .max(ASSET_MAX_TAGS)
  .transform(tags => [...new Set(tags)])

/** 表单里的标签用逗号（中英文均可）分隔，空串表示没有标签 */
export const AssetTagsFieldSchema = z
  .string()
  .transform(value =>
    value
      .split(/[,，]/)
      .map(tag => tag.trim())
      .filter(Boolean),
  )
  .pipe(AssetTagsSchema)

export const AssetSchema = z.object({
  id: z.uuid(),
  kind: z.enum(AssetKind),
  name: z.string(),
  description: z.string(),
  tags: z.array(z.string()),
  authenticity: z.enum(AssetAuthenticity),
  source: z.enum(AssetSource),
  /** 从生成任务存入时为该任务 id，便于回溯 */
  sourceGenerationId: z.uuid().nullable(),
  status: z.enum(AssetStatus),
  contentType: z.string(),
  bytes: z.number().int().min(0),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
  /** 音频时长（秒）；图片或无法识别时为空 */
  durationSec: z.number().positive().nullable(),
  /** 音频的授权说明或来源；图片为空 */
  licenseNote: z.string().nullable(),
  /** 被添加为参考图或用作配乐的次数 */
  usageCount: z.number().int().min(0),
  lastUsedAt: z.iso.datetime().nullable(),
  mediaUrl: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type Asset = z.infer<typeof AssetSchema>

export const AssetPageSchema = pageResultSchema(AssetSchema)

export const AssetListQuerySchema = PaginationQuerySchema.extend({
  /** 默认只列图片，参考图选择等既有调用方不会看到音频 */
  kind: z.enum(AssetKind).default(AssetKind.IMAGE),
  /** 匹配名称、描述与标签 */
  keyword: z.string().trim().max(ASSET_MAX_NAME).optional(),
  tag: AssetTagSchema.optional(),
  authenticity: z.enum(AssetAuthenticity).optional(),
  source: z.enum(AssetSource).optional(),
  status: z.enum(AssetStatus).default(AssetStatus.ACTIVE),
})
export type AssetListQuery = z.infer<typeof AssetListQuerySchema>

/** 素材的可编辑信息；存入时都可省略，名称缺省时由服务端按来源命名 */
const AssetInfoSchema = z.object({
  name: AssetNameSchema.optional(),
  description: AssetDescriptionSchema.optional(),
  authenticity: z.enum(AssetAuthenticity).optional(),
})

/** 上传表单字段（图片作为文件字段 image 上传），标签用逗号分隔 */
export const UploadAssetRequestSchema = AssetInfoSchema.extend({
  tags: AssetTagsFieldSchema.optional(),
})
export type UploadAssetRequest = z.infer<typeof UploadAssetRequestSchema>

/** 背景音乐上传表单字段（音频作为文件字段 audio 上传），授权说明必填；音频不区分真实性 */
export const UploadAudioAssetRequestSchema = AssetInfoSchema.omit({ authenticity: true }).extend({
  tags: AssetTagsFieldSchema.optional(),
  licenseNote: AssetLicenseNoteSchema,
})
export type UploadAudioAssetRequest = z.infer<typeof UploadAudioAssetRequestSchema>

/** licenseNote 只能修改音频素材 */
export const UpdateAssetRequestSchema = AssetInfoSchema.extend({
  tags: AssetTagsSchema.optional(),
  licenseNote: AssetLicenseNoteSchema.optional(),
  status: z.enum(AssetStatus).optional(),
}).refine(body => Object.values(body).some(value => value !== undefined), '至少修改一项')
export type UpdateAssetRequest = z.infer<typeof UpdateAssetRequestSchema>

/** 把生成任务里的参考图或三视图存入素材库；Agent 生成的三视图固定为 AI 生成，忽略 authenticity */
export const SaveToAssetLibraryRequestSchema = AssetInfoSchema.extend({
  tags: AssetTagsSchema.optional(),
})
export type SaveToAssetLibraryRequest = z.infer<typeof SaveToAssetLibraryRequestSchema>

/** 本工作空间已有相同内容时返回已有素材且 created=false（已归档的会恢复） */
export const SaveAssetResultSchema = z.object({
  asset: AssetSchema,
  created: z.boolean(),
})
export type SaveAssetResult = z.infer<typeof SaveAssetResultSchema>

/** 从素材库把一张图片添加为生成任务的首帧图或参考图 */
export const AttachAssetReferenceRequestSchema = z.object({
  assetId: z.uuid(),
  role: z.enum(VideoReferenceRole),
  name: VideoReferenceImageNameSchema.optional(),
})
export type AttachAssetReferenceRequest = z.infer<typeof AttachAssetReferenceRequestSchema>
