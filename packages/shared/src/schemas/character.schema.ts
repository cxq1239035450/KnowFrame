/**
 * @file 角色卡 schema
 * @description 定义工作空间角色卡（名称、外观、服装、性格、说话语气、预留的音色 id、状态、已确认的设定图）及其图片（存放在素材库，记录用途、来源、排序与 Agent 生成设定图的轮次和状态）、列表查询、创建与修改、上传或从素材库添加图片、从图片提取外观与服装描述、调整图片、生成与确认设定图的请求，以及生成任务选用角色的 id 列表与名称快照。不暴露存储路径。
 */
import { z } from 'zod'
import {
  CHARACTER_MAX_EXTRACT_IMAGES,
  CHARACTER_MAX_IMAGES,
  CHARACTER_MAX_NAME,
  CHARACTER_MAX_SHEET_NOTE,
  CHARACTER_MAX_TRAIT,
  CHARACTER_MAX_VOICE_ID,
  VIDEO_MAX_CHARACTERS,
} from '../constants/character.constants'
import { AssetAuthenticity } from '../enums/asset.enum'
import {
  CharacterImageOrigin,
  CharacterImageRole,
  CharacterImageStatus,
  CharacterStatus,
} from '../enums/character.enum'
import { PaginationQuerySchema, pageResultSchema } from './common.schema'

const singleLine = /^[^\r\n\t]*$/

/** multipart 表单中的空字符串视为未填写 */
const emptyToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value

/** 角色名称会原样写进分镜画面描述并作为分镜资源名称，因此必须单行且不超过资源名称上限 */
export const CharacterNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(CHARACTER_MAX_NAME)
  .regex(singleLine)

export const CharacterTraitSchema = z.string().trim().max(CHARACTER_MAX_TRAIT)

export const CharacterImageSchema = z.object({
  id: z.uuid(),
  /** 素材库中的素材 id；生成中或生成失败的设定图为 null */
  assetId: z.uuid().nullable(),
  role: z.enum(CharacterImageRole),
  origin: z.enum(CharacterImageOrigin),
  status: z.enum(CharacterImageStatus),
  sortOrder: z.number().int().min(0),
  /** Agent 生成时角色的设定图版本号；上传与素材库选取为 null */
  round: z.number().int().positive().nullable(),
  /** 生成时附带的修改意见 */
  note: z.string().nullable(),
  engine: z.string().nullable(),
  error: z.string().nullable(),
  /** 素材媒体地址；没有素材时为 null */
  mediaUrl: z.string().nullable(),
  createdAt: z.iso.datetime(),
})
export type CharacterImage = z.infer<typeof CharacterImageSchema>

/** 最近一次设定图生成：running 表示仍在排队或执行，页面据此轮询 */
export const CharacterSheetGenerationSchema = z.object({
  imageId: z.uuid(),
  round: z.number().int().positive(),
  status: z.enum(CharacterImageStatus),
  note: z.string().nullable(),
  error: z.string().nullable(),
  running: z.boolean(),
})
export type CharacterSheetGeneration = z.infer<typeof CharacterSheetGenerationSchema>

export const CharacterSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  appearance: z.string(),
  wardrobe: z.string(),
  personality: z.string(),
  speakingTone: z.string(),
  /** 预留给后续配音的音色 id，当前不使用 */
  voiceId: z.string().nullable(),
  status: z.enum(CharacterStatus),
  /** 已确认的设定图对应的素材 id；未确认为 null */
  confirmedSheetAssetId: z.uuid().nullable(),
  /** 列表封面：已确认的设定图，否则第一张图片；没有图片为 null */
  coverUrl: z.string().nullable(),
  /** 可用的图片（上传、素材库选取与生成成功的设定图），按排序 */
  images: z.array(CharacterImageSchema),
  /** 最近一次设定图生成；从未生成为 null */
  sheetGeneration: CharacterSheetGenerationSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type Character = z.infer<typeof CharacterSchema>

export const CharacterPageSchema = pageResultSchema(CharacterSchema)

export const CharacterListQuerySchema = PaginationQuerySchema.extend({
  /** 匹配名称 */
  keyword: z.preprocess(emptyToUndefined, z.string().trim().max(CHARACTER_MAX_NAME).optional()),
  status: z.enum(CharacterStatus).default(CharacterStatus.ACTIVE),
})
export type CharacterListQuery = z.infer<typeof CharacterListQuerySchema>

export const CreateCharacterRequestSchema = z.object({
  name: CharacterNameSchema,
  appearance: CharacterTraitSchema.default(''),
  wardrobe: CharacterTraitSchema.default(''),
  personality: CharacterTraitSchema.default(''),
  speakingTone: CharacterTraitSchema.default(''),
})
export type CreateCharacterRequest = z.infer<typeof CreateCharacterRequestSchema>

/** 修改角色设定，或归档 / 恢复；音色 id 传 null 清除 */
export const UpdateCharacterRequestSchema = z
  .object({
    name: CharacterNameSchema.optional(),
    appearance: CharacterTraitSchema.optional(),
    wardrobe: CharacterTraitSchema.optional(),
    personality: CharacterTraitSchema.optional(),
    speakingTone: CharacterTraitSchema.optional(),
    voiceId: z.string().trim().min(1).max(CHARACTER_MAX_VOICE_ID).nullable().optional(),
    status: z.enum(CharacterStatus).optional(),
  })
  .refine(body => Object.values(body).some(value => value !== undefined), '至少修改一项')
export type UpdateCharacterRequest = z.infer<typeof UpdateCharacterRequestSchema>

/** 上传表单字段（图片作为文件字段 image 上传） */
export const UploadCharacterImageRequestSchema = z.object({
  role: z.preprocess(
    emptyToUndefined,
    z.enum(CharacterImageRole).default(CharacterImageRole.EXTRA),
  ),
  authenticity: z.preprocess(emptyToUndefined, z.enum(AssetAuthenticity).optional()),
})
export type UploadCharacterImageRequest = z.infer<typeof UploadCharacterImageRequestSchema>

export const AddCharacterImageFromAssetRequestSchema = z.object({
  assetId: z.uuid(),
  role: z.enum(CharacterImageRole).default(CharacterImageRole.EXTRA),
})
export type AddCharacterImageFromAssetRequest = z.infer<
  typeof AddCharacterImageFromAssetRequestSchema
>

/** sortOrder 为图片在角色中的新位置（从 0 开始），其余图片顺延 */
export const UpdateCharacterImageRequestSchema = z
  .object({
    role: z.enum(CharacterImageRole).optional(),
    sortOrder: z
      .int()
      .min(0)
      .max(CHARACTER_MAX_IMAGES - 1)
      .optional(),
  })
  .refine(body => body.role !== undefined || body.sortOrder !== undefined, '至少修改一项')
export type UpdateCharacterImageRequest = z.infer<typeof UpdateCharacterImageRequestSchema>

/** 生成或重新生成设定图；有修改意见时 Agent 在当前已确认的设定图基础上调整 */
export const GenerateCharacterSheetRequestSchema = z.object({
  note: z.string().trim().max(CHARACTER_MAX_SHEET_NOTE).optional(),
})
export type GenerateCharacterSheetRequest = z.infer<typeof GenerateCharacterSheetRequestSchema>

/** 确认一张图片为设定图；imageId 为 null 时取消确认 */
export const ConfirmCharacterSheetRequestSchema = z.object({
  imageId: z.uuid().nullable(),
})
export type ConfirmCharacterSheetRequest = z.infer<typeof ConfirmCharacterSheetRequestSchema>

export const CharacterImageParamSchema = z.object({
  id: z.uuid(),
  imageId: z.uuid(),
})
export type CharacterImageParam = z.infer<typeof CharacterImageParamSchema>

/**
 * 从图片提取角色外观与服装的请求字段：图片可作为 multipart 文件字段 images 上传，
 * 也可传素材库中的 assetIds（支持 JSON 数组或逗号分隔串），两者合计最多 CHARACTER_MAX_EXTRACT_IMAGES 张。
 */
export const ExtractCharacterTraitsAssetIdsSchema = z.preprocess(
  value => {
    if (typeof value !== 'string') return value
    const ids = value
      .split(',')
      .map(item => item.trim())
      .filter(Boolean)
    return ids.length ? ids : undefined
  },
  z
    .array(z.uuid())
    .max(CHARACTER_MAX_EXTRACT_IMAGES)
    .refine(ids => new Set(ids).size === ids.length, '素材不能重复')
    .optional(),
)

export const ExtractCharacterTraitsRequestSchema = z.object({
  assetIds: ExtractCharacterTraitsAssetIdsSchema,
})
export type ExtractCharacterTraitsRequest = z.infer<typeof ExtractCharacterTraitsRequestSchema>

/** 从图片中识别出的可见外观与服装设定草稿 */
export const ExtractedCharacterTraitsSchema = z.object({
  appearance: CharacterTraitSchema,
  wardrobe: CharacterTraitSchema,
})
export type ExtractedCharacterTraits = z.infer<typeof ExtractedCharacterTraitsSchema>

/**
 * 生成任务选用的角色 id：页面以 JSON 数组提交，multipart 表单中用逗号分隔（也接受重复字段）；
 * 空串视为未选，最多 VIDEO_MAX_CHARACTERS 个且不能重复。
 */
export const VideoCharacterIdsSchema = z.preprocess(
  value => {
    if (typeof value !== 'string') return value
    const ids = value
      .split(',')
      .map(item => item.trim())
      .filter(Boolean)
    return ids.length ? ids : undefined
  },
  z
    .array(z.uuid())
    .max(VIDEO_MAX_CHARACTERS)
    .refine(ids => new Set(ids).size === ids.length, '角色不能重复')
    .optional(),
)

/** 生成任务创建时选用角色的名称快照 */
export const VideoGenerationCharacterSchema = z.object({
  id: z.uuid(),
  name: z.string(),
})
export type VideoGenerationCharacter = z.infer<typeof VideoGenerationCharacterSchema>
