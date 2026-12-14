/**
 * @file 视频参考图枚举
 * @description 分镜内的图片资源分类、生成视频时人工上传的图片用途（首帧图每个任务最多一张，只用于第一段；参考图随每段一起交给视频模型），以及参考图的来源（上传、素材库、素材拓展 AI 生成）。
 */
export const VideoReferenceRole = {
  FIRST_FRAME: 'first_frame',
  REFERENCE: 'reference',
} as const
export type VideoReferenceRole = (typeof VideoReferenceRole)[keyof typeof VideoReferenceRole]

/** 参考图来源；AI 生成的参考图只作画面参考，审核与写稿时不能当作实拍或事实依据 */
export const VideoReferenceOrigin = {
  UPLOAD: 'upload',
  ASSET: 'asset',
  AI_GENERATED: 'ai_generated',
} as const
export type VideoReferenceOrigin = (typeof VideoReferenceOrigin)[keyof typeof VideoReferenceOrigin]

/** 分镜正文中标注的图片资源类别。 */
export const VideoResourceKind = {
  PERSON: 'person',
  PROP: 'prop',
  SCENE: 'scene',
} as const
export type VideoResourceKind = (typeof VideoResourceKind)[keyof typeof VideoResourceKind]
