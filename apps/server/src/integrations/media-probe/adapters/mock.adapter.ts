/**
 * @file 媒体探测 mock 适配器
 * @description 不调用外部命令：WAV 按文件头中的字节率与 data 块长度算出时长，其他格式时长为空；总是认为有音轨。同一输入总得到同一结果，供本地开发与测试离线运行。
 */
import type { EngineInfo } from '../../integration.types'
import type { AudioProbeResult, MediaProbePort, ProbeAudioInput } from '../media-probe.port'

/** 遍历 RIFF 块找到 fmt 的字节率与 data 的长度；文件头不完整时返回 null */
export function wavDurationSec(bytes: Buffer): number | null {
  if (bytes.length < 12 || bytes.toString('ascii', 8, 12) !== 'WAVE') return null
  let byteRate: number | null = null
  let offset = 12
  while (offset + 8 <= bytes.length) {
    const id = bytes.toString('ascii', offset, offset + 4)
    const size = bytes.readUInt32LE(offset + 4)
    if (id === 'fmt ' && offset + 16 <= bytes.length) byteRate = bytes.readUInt32LE(offset + 16)
    if (id === 'data') {
      if (!byteRate) return null
      const length = Math.min(size, bytes.length - offset - 8)
      return length > 0 ? Math.round((length / byteRate) * 1000) / 1000 : null
    }
    offset += 8 + size + (size % 2)
  }
  return null
}

export class MockMediaProbeAdapter implements MediaProbePort {
  readonly engine: EngineInfo = { id: 'mock', label: '模拟媒体探测（仅解析 WAV 文件头）' }

  async probeAudio(input: ProbeAudioInput): Promise<AudioProbeResult> {
    return {
      durationSec: input.extension === 'wav' ? wavDurationSec(input.bytes) : null,
      hasAudio: true,
    }
  }
}
