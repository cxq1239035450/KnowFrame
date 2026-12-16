/**
 * @file 媒体探测能力接口
 * @description 定义读取音频文件时长与是否含音轨的接口及注入 token。素材库上传背景音乐时通过 MEDIA_PROBE_PORT 注入；调用方先按文件签名确认格式，再交来文件字节与扩展名。探测失败不代表文件不可用，是否拒收由调用方决定。
 */
import type { EngineInfo } from '../integration.types'

export const MEDIA_PROBE_PORT = Symbol('MEDIA_PROBE_PORT')

export interface ProbeAudioInput {
  bytes: Buffer
  /** 文件扩展名（不含点），探测工具按它识别容器 */
  extension: string
}

export interface AudioProbeResult {
  /** 时长（秒），无法读取时为 null */
  durationSec: number | null
  /** 文件中是否有音频流 */
  hasAudio: boolean
}

export interface MediaProbePort {
  readonly engine: EngineInfo
  probeAudio(input: ProbeAudioInput): Promise<AudioProbeResult>
}
