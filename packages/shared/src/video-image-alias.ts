/**
 * @file 视频图片别名
 * @description 创作助手的上下文与回答中用别名指代本任务的图片，真实图片 id 只在服务端映射：普通参考图为 R{seq}，素材拓展 AI 生成的参考图为 M{seq}，首帧图为 F，已确认的三视图设定图为 V。seq 在同一生成任务内递增、删除后不复用，同一张图的别名在多轮对话中保持不变。
 */
import { z } from 'zod'
import { VideoReferenceOrigin, VideoReferenceRole } from './enums/video-reference.enum'

export const VIDEO_FIRST_FRAME_ALIAS = 'F'
export const VIDEO_PRODUCT_VIEW_ALIAS = 'V'

const ALIAS_PATTERN = /^(?:[RM][1-9]\d{0,5}|F|V)$/

/** 模型或用户可能写成小写或带 @，统一规整后再校验 */
export const VideoImageAliasSchema = z
  .string()
  .trim()
  .transform(value => value.replace(/^@/, '').toUpperCase())
  .pipe(z.string().regex(ALIAS_PATTERN, '图片别名应为 R1、M1、F 或 V 这样的格式'))

export const VideoImageAliasKind = {
  REFERENCE: 'reference',
  GENERATED: 'generated',
  FIRST_FRAME: 'first_frame',
  PRODUCT_VIEW: 'product_view',
} as const
export type VideoImageAliasKind = (typeof VideoImageAliasKind)[keyof typeof VideoImageAliasKind]

export interface ParsedVideoImageAlias {
  kind: VideoImageAliasKind
  /** 只有 R、M 带序号 */
  seq?: number
}

export function videoImageAlias(image: {
  role: VideoReferenceRole
  origin?: VideoReferenceOrigin | null
  seq: number
}): string {
  if (image.role === VideoReferenceRole.FIRST_FRAME) return VIDEO_FIRST_FRAME_ALIAS
  return `${image.origin === VideoReferenceOrigin.AI_GENERATED ? 'M' : 'R'}${image.seq}`
}

/** 格式不对时返回 null；不判断图片是否存在或属于哪个任务 */
export function parseVideoImageAlias(raw: string): ParsedVideoImageAlias | null {
  const parsed = VideoImageAliasSchema.safeParse(raw)
  if (!parsed.success) return null
  const alias = parsed.data
  if (alias === VIDEO_FIRST_FRAME_ALIAS) return { kind: VideoImageAliasKind.FIRST_FRAME }
  if (alias === VIDEO_PRODUCT_VIEW_ALIAS) return { kind: VideoImageAliasKind.PRODUCT_VIEW }
  return {
    kind: alias.startsWith('M') ? VideoImageAliasKind.GENERATED : VideoImageAliasKind.REFERENCE,
    seq: Number(alias.slice(1)),
  }
}
