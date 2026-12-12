/**
 * @file 视频分析上传与链接请求构造
 * @description 上传前的格式与大小校验、multipart 表单构造（可选企业画像，补充维度逗号分隔，空字符串表示不分析补充维度），以及把按链接分析的表单转换为请求体并给出校验提示；纯函数。
 */
import {
  type CreateVideoAnalysisLinkRequest,
  CreateVideoAnalysisLinkRequestSchema,
  VIDEO_MAX_UPLOAD_BYTES,
  VIDEO_UPLOAD_MIME_TYPES,
  type VideoAnalysisAspect,
} from '@knowframe/shared'

export function validateAnalysisFile(file: { type: string; size: number }): string | null {
  if (!(VIDEO_UPLOAD_MIME_TYPES as readonly string[]).includes(file.type)) {
    return '只支持 MP4、MOV、WebM 视频'
  }
  if (file.size === 0) return '视频文件为空'
  if (file.size > VIDEO_MAX_UPLOAD_BYTES) {
    return `视频不能超过 ${VIDEO_MAX_UPLOAD_BYTES / 1024 / 1024} MB`
  }
  return null
}

export interface AnalysisUploadMeta {
  profileId?: string
  title?: string
  sourceUrl?: string
  note?: string
  aspects: VideoAnalysisAspect[]
}

export function buildAnalysisFormData(
  file: Blob,
  fileName: string,
  { aspects, ...meta }: AnalysisUploadMeta,
): FormData {
  const form = new FormData()
  form.append('file', file, fileName)
  Object.entries(meta).forEach(([key, value]) => {
    const trimmed = value?.trim()
    if (trimmed) form.append(key, trimmed)
  })
  // 不传表示全部分析，所以一个都不选时要显式传空字符串
  form.append('aspects', aspects.join(','))
  return form
}

export interface AnalysisLinkValues {
  url: string
  profileId?: string
  title?: string
  note?: string
  aspects: VideoAnalysisAspect[]
}

export type AnalysisLinkResult =
  { ok: true; value: CreateVideoAnalysisLinkRequest } | { ok: false; error: string }

export function buildAnalysisLinkRequest(values: AnalysisLinkValues): AnalysisLinkResult {
  const parsed = CreateVideoAnalysisLinkRequestSchema.safeParse({
    url: values.url.trim(),
    profileId: values.profileId,
    title: values.title,
    note: values.note,
    aspects: values.aspects,
  })
  if (parsed.success) return { ok: true, value: parsed.data }
  const urlInvalid = parsed.error.issues.some(issue => issue.path[0] === 'url')
  return { ok: false, error: urlInvalid ? '请输入完整的 http(s) 视频链接' : '分析参数不合法' }
}
