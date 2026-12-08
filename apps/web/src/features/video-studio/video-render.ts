/**
 * @file 成片展示与上传校验
 * @description 成片的名称、来源、分辨率展示，以及上传前对视频格式与大小的校验和 multipart 表单构造；纯函数。
 */
import {
  VIDEO_MAX_UPLOAD_BYTES,
  VIDEO_UPLOAD_MIME_TYPES,
  type VideoRender,
  VideoRenderSource,
} from '@knowframe/shared'
import type { StatusBadge } from './generation-status'

export const RENDER_SOURCE_META: Record<VideoRenderSource, StatusBadge> = {
  [VideoRenderSource.GENERATED]: { label: '生成', color: 'blue' },
  [VideoRenderSource.UPLOADED]: { label: '上传', color: 'purple' },
}

export function renderDisplayName(render: Pick<VideoRender, 'id' | 'title'>): string {
  return render.title?.trim() || `未命名视频 ${render.id.slice(0, 8)}`
}

export function renderOptionLabel(
  render: Pick<VideoRender, 'id' | 'title' | 'ratingCount'>,
): string {
  return `${renderDisplayName(render)}（已评 ${render.ratingCount} 次）`
}

export function formatResolution(width: number | null, height: number | null): string {
  return width && height ? `${width}×${height}` : '-'
}

export function validateVideoFile(file: { type: string; size: number }): string | null {
  if (!(VIDEO_UPLOAD_MIME_TYPES as readonly string[]).includes(file.type)) {
    return '只支持 MP4、MOV、WebM 视频'
  }
  if (file.size === 0) return '视频文件为空'
  if (file.size > VIDEO_MAX_UPLOAD_BYTES) {
    return `视频不能超过 ${VIDEO_MAX_UPLOAD_BYTES / 1024 / 1024} MB`
  }
  return null
}

export function buildUploadFormData(
  file: Blob,
  fileName: string,
  meta: { title?: string; topic?: string },
): FormData {
  const form = new FormData()
  form.append('file', file, fileName)
  const title = meta.title?.trim()
  const topic = meta.topic?.trim()
  if (title) form.append('title', title)
  if (topic) form.append('topic', topic)
  return form
}
