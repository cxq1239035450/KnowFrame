/**
 * @file 参考图与首帧展示规则
 * @description 生成任务下人工上传的首帧图与参考图：能否使用“首帧起拍”引导、还能添加几张参考图、图片名称的显示与规整，以及上传请求的 multipart 表单构造。纯函数，便于单测。
 */
import {
  VIDEO_MAX_REFERENCE_IMAGES,
  VIDEO_MAX_REFERENCE_NAME,
  type VideoReferenceImage,
  VideoReferenceImageNameSchema,
  type VideoReferenceImageSet,
  type VideoReferenceRole,
} from '@knowframe/shared'

/** 只有上传了首帧图，第一段才能严格以首帧开头 */
export function canUseFirstFrameMode(set: VideoReferenceImageSet | undefined): boolean {
  return Boolean(set?.firstFrame)
}

export function remainingReferenceSlots(set: VideoReferenceImageSet | undefined): number {
  return Math.max(0, VIDEO_MAX_REFERENCE_IMAGES - (set?.references.length ?? 0))
}

/** role 与 name 放在文件字段之前，服务端解析到文件时已经拿到用途和名称 */
export function buildReferenceUploadForm(
  file: Blob,
  role: VideoReferenceRole,
  name?: string,
): FormData {
  const form = new FormData()
  form.append('role', role)
  if (name) form.append('name', name)
  form.append('image', file)
  return form
}

/** 未命名的参考图按上传顺序显示编号 */
export function referenceImageLabel(
  image: Pick<VideoReferenceImage, 'name'>,
  index: number,
): string {
  return image.name?.trim() || `参考图 ${index + 1}`
}

// 相机、手机、聊天软件和截图工具自动生成的文件名，只有前缀加日期、编号，用作名称没有意义。
const GENERIC_NAME =
  /^(?:img|dsc[nf]?|dcim|pxl|mvimg|vid|photo|pic|image|screenshot|screen ?shot|scan|wx_camera|mmexport|wechatimg|微信图片|截屏|屏幕截图|截图|图片|照片|未命名|无标题|untitled)?(?:[\d\s_\-.:()（）]|\bat\b)*$/i
const HASH_NAME =
  /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$|^[0-9a-f]{16,}$/i

/** 文件名（不含扩展名）是否只是自动生成的编号 */
export function isGenericFileName(stem: string): boolean {
  const value = stem.trim()
  return !value || GENERIC_NAME.test(value) || HASH_NAME.test(value)
}

/** 上传时用文件名（去掉路径和扩展名）作为默认名称，自动生成的编号类文件名不用 */
export function defaultReferenceName(fileName: string): string {
  const base =
    fileName
      .split(/[\\/]/)
      .at(-1)
      ?.replace(/\.(png|jpe?g|webp)$/i, '')
      .replace(/[\r\n\t]+/g, ' ')
      .trim() ?? ''
  if (isGenericFileName(base)) return ''
  return base
    .slice(0, VIDEO_MAX_REFERENCE_NAME)
    .replace(/[\uD800-\uDBFF]$/, '')
    .trim()
}

/** 校验并规整用户输入的名称；不合法时返回 undefined */
export function normalizeReferenceName(value: string): string | undefined {
  const parsed = VideoReferenceImageNameSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}
