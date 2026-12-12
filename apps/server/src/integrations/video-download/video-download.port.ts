/**
 * @file 视频下载能力接口
 * @description 定义按视频页链接下载视频文件的接口及注入 token：输入链接、大小上限与超时，返回视频文件字节与扩展名。业务模块（视频分析按链接分析）只通过 VIDEO_DOWNLOAD_PORT 注入；下载结果的格式由调用方按文件签名再次确认，不信任扩展名；simulated 表示返回的是样例视频而不是链接里的视频。
 */
import type { EngineInfo } from '../integration.types'

export const VIDEO_DOWNLOAD_PORT = Symbol('VIDEO_DOWNLOAD_PORT')

export interface DownloadVideoInput {
  /** 视频页链接（抖音、小红书、B 站等平台页面或视频直链） */
  url: string
  /** 文件大小上限（字节），超出时报不可重试错误 */
  maxBytes: number
  timeoutMs: number
  /** 用于临时目录命名与日志，通常为队列 jobId */
  jobKey: string
}

export interface DownloadVideoResult {
  bytes: Buffer
  /** 下载文件的扩展名（不含点），如 mp4 */
  extension: string
}

export interface VideoDownloadPort {
  readonly engine: EngineInfo
  /** 返回的是与链接无关的样例视频（mock），调用方需要标记，切换到真实下载后重新下载 */
  readonly simulated: boolean
  download(input: DownloadVideoInput): Promise<DownloadVideoResult>
}
