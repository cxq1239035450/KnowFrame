/**
 * @file 素材库常量
 * @description 素材名称、描述、标签的长度与数量上限，以及上传图片的大小上限（与视频参考图一致，素材可以直接作为参考图使用）。
 */
import { VIDEO_MAX_IMAGE_BYTES } from './video-studio.constants'

export const ASSET_MAX_NAME = 60
export const ASSET_MAX_DESCRIPTION = 500
export const ASSET_MAX_TAGS = 10
export const ASSET_MAX_TAG = 20
export const ASSET_MAX_UPLOAD_BYTES = VIDEO_MAX_IMAGE_BYTES
