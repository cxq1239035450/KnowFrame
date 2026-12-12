/**
 * @file 视频下载 mock 适配器
 * @description 不联网：任何链接都返回同一段内置样例视频（3 秒竖屏 MP4，1.5 秒处切换镜头），供本地开发与测试走通“下载 → 抽帧 → 分析”流程；域名以 .invalid 结尾的链接模拟视频不存在（不可重试）。
 */
import { IntegrationError } from '../../integration.error'
import type { EngineInfo } from '../../integration.types'
import type {
  DownloadVideoInput,
  DownloadVideoResult,
  VideoDownloadPort,
} from '../video-download.port'
import { MOCK_VIDEO_BASE64 } from './mock-video.fixture'

export const MOCK_VIDEO_BYTES = Buffer.from(MOCK_VIDEO_BASE64, 'base64')

export class MockVideoDownloadAdapter implements VideoDownloadPort {
  readonly engine: EngineInfo = { id: 'mock', label: '模拟下载（内置样例视频）' }
  readonly simulated = true

  async download(input: DownloadVideoInput): Promise<DownloadVideoResult> {
    if (new URL(input.url).hostname.endsWith('.invalid')) {
      throw new IntegrationError('video-download', '视频不存在或无法访问', false)
    }
    if (MOCK_VIDEO_BYTES.length > input.maxBytes) {
      throw new IntegrationError('video-download', '视频超过大小上限', false)
    }
    return { bytes: Buffer.from(MOCK_VIDEO_BYTES), extension: 'mp4' }
  }
}
