/**
 * @file 参考图与首帧展示规则
 * @description 生成任务下人工上传的首帧图与参考图：能否使用“首帧优先”引导、还能添加几张参考图，以及上传请求的 multipart 表单构造。纯函数，便于单测。
 */
import {
  VIDEO_MAX_REFERENCE_IMAGES,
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

/** role 放在文件字段之前，服务端解析到文件时已经拿到用途 */
export function buildReferenceUploadForm(file: Blob, role: VideoReferenceRole): FormData {
  const form = new FormData()
  form.append('role', role)
  form.append('image', file)
  return form
}
