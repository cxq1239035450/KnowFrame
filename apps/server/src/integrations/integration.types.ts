/**
 * @file 接入层公共类型
 * @description 多个外部能力接口共用的输入输出类型（图片素材、引擎信息），只含项目自己的类型。
 */

/** 图片素材的扩展名，由文件签名判定，不信任客户端提供的文件名或 MIME */
export type ImageExtension = 'png' | 'jpg' | 'webp'

export interface ImageAsset {
  bytes: Buffer
  extension: ImageExtension
}

/** 适配器对外展示的引擎信息 */
export interface EngineInfo {
  id: string
  label: string
}
