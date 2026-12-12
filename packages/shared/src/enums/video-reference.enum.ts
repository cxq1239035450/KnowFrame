/**
 * @file 视频参考图枚举
 * @description 生成视频时人工上传的图片用途：首帧图（每个任务最多一张，只用于第一段）与参考图（随每段一起交给视频模型）。
 */
export const VideoReferenceRole = {
  FIRST_FRAME: 'first_frame',
  REFERENCE: 'reference',
} as const
export type VideoReferenceRole = (typeof VideoReferenceRole)[keyof typeof VideoReferenceRole]
