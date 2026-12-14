/**
 * @file 分镜资源侧栏文件规则
 * @description 仅接受当前任务的有效参考图，识别上传后唯一新增的图片并生成安全的显示名称；参考图已命名时优先显示并用作默认资源名称，与已有资源重名时自动加序号，编号类文件名不用作名称。保存绑定时只返回共享协议允许的字段。
 */
import {
  type VideoReferenceImage,
  VideoReferenceImageSchema,
  type VideoReferenceImageSet,
  VideoReferenceRole,
  type VideoShotResource,
  VideoShotResourceSchema,
} from '@knowframe/shared'
import { isGenericFileName } from '../reference-images'

export interface ShotResourceChoice {
  image: VideoReferenceImage
  fileName?: string
  label: string
}

function available(generationId: string, image: VideoReferenceImage): boolean {
  return (
    image.generationId === generationId &&
    image.role === VideoReferenceRole.REFERENCE &&
    VideoReferenceImageSchema.safeParse(image).success
  )
}

export function shotResourceChoices(
  generationId: string,
  references: VideoReferenceImage[],
  resources: VideoShotResource[],
  uploads: Record<string, string>,
): ShotResourceChoice[] {
  return references
    .filter(image => available(generationId, image))
    .map((image, index) => {
      const fileName =
        uploads[image.id] ??
        resources.find(item => item.imageId === image.id && item.fileName)?.fileName
      return { image, fileName, label: image.name?.trim() || fileName || `参考图 ${index + 1}` }
    })
}

export function uploadedImageId(
  generationId: string,
  before: VideoReferenceImage[],
  result: VideoReferenceImageSet,
): string | undefined {
  if (result.generationId !== generationId) return
  // 上传返回整个集合，并发新增多个文件时不能猜测哪个 ID 属于当前文件。
  const added = result.references.filter(
    image => available(generationId, image) && !before.some(item => item.id === image.id),
  )
  return added.length === 1 ? added[0]?.id : undefined
}

function shorten(value: string, limit: number): string {
  return value
    .slice(0, limit)
    .replace(/[\uD800-\uDBFF]$/, '')
    .trim()
}

const EXTENSION = /\.(png|jpe?g|webp)$/i

export function shotFileName(name: string): string {
  const file =
    name
      .split(/[\\/]/)
      .at(-1)
      ?.replace(/[\r\n\t]+/g, ' ')
      .trim() || '图片'
  const ext = file.match(EXTENSION)?.[0] ?? ''
  return file.length <= 160 ? file : shorten(file, 160 - ext.length) + ext
}

export function suggestShotName(selectionText: string, fileName?: string): string {
  const stem = fileName?.replace(EXTENSION, '') ?? ''
  return selectionText.trim() || (isGenericFileName(stem) ? '' : shorten(stem, 40))
}

/** 图片名作默认资源名时，与已有资源重名就依次加序号；选中的正文必须原样使用，不走这里 */
export function uniqueShotName(base: string, resources: VideoShotResource[]): string {
  const name = base.trim()
  const taken = new Set(resources.map(item => item.name.trim()))
  if (!name || !taken.has(name)) return name
  for (let index = 2; ; index++) {
    const suffix = ' ' + index
    const next = shorten(name, 40 - suffix.length) + suffix
    if (!taken.has(next)) return next
  }
}

export function prepareShotResource(
  kind: VideoShotResource['kind'],
  name: string,
  selected: ShotResourceChoice | undefined,
  resources: VideoShotResource[],
  previousName?: string,
): { nameError?: string; resource?: VideoShotResource } {
  if (name && !VideoShotResourceSchema.shape.name.safeParse(name).success) {
    return { nameError: '请输入 1 至 40 个字符，不能换行或包含制表符。' }
  }
  if (resources.some(item => item.name !== previousName && item.name.trim() === name.trim())) {
    return { nameError: '本任务已使用这个名称，请换一个。' }
  }
  const parsed = VideoShotResourceSchema.safeParse({
    kind,
    name,
    imageId: selected?.image.id,
    fileName: selected?.fileName,
  })
  return parsed.success ? { resource: parsed.data } : {}
}
