/**
 * @file 素材库常量
 * @description 素材名称、描述、标签、授权说明的长度与数量上限，上传图片的大小上限（与视频参考图一致，素材可以直接作为参考图使用），以及背景音乐的大小上限与支持的格式。
 */
import { VIDEO_MAX_IMAGE_BYTES } from './video-studio.constants'

export const ASSET_MAX_NAME = 60
export const ASSET_MAX_DESCRIPTION = 500
export const ASSET_MAX_TAGS = 10
export const ASSET_MAX_TAG = 20
export const ASSET_MAX_UPLOAD_BYTES = VIDEO_MAX_IMAGE_BYTES
export const ASSET_MAX_AUDIO_UPLOAD_BYTES = 30 * 1024 * 1024
export const ASSET_MAX_LICENSE_NOTE = 500
/** 背景音乐支持的文件扩展名；服务端按文件签名识别真实格式，不信任扩展名 */
export const ASSET_AUDIO_EXTENSIONS = ['mp3', 'm4a', 'wav', 'ogg'] as const
