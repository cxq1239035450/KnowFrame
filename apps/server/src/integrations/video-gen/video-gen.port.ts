/**
 * @file 视频生成能力接口
 * @description 定义根据镜头描述生成视频片段的接口及注入 token。当前没有业务模块调用（成片由 Remotion 渲染），保留供后续接入视频生成模型使用。
 */
export const VIDEO_GEN_PORT = Symbol('VIDEO_GEN_PORT')

export interface GenerateShotInput {
  description: string
  durationSec: number
}

export interface GenerateShotResult {
  video: Buffer
  format: 'mp4'
}

export interface VideoGenPort {
  generateShot(input: GenerateShotInput): Promise<GenerateShotResult>
}
