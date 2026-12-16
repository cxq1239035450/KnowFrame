/**
 * @file 视频分镜请求体配置
 * @description 长片分镜及字幕按 UTF-8 编码后可能超过默认 100 KB，仅为接收分镜的 JSON 请求放宽上限。
 */
import type { IncomingMessage } from 'http'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { API_PREFIX } from './app.constants'

const STORYBOARD_PATH = new RegExp(
  `^/${API_PREFIX}/video-generations/[^/]+/(production-reviews|production-checks|clip-preview|clip-runs|compositions|render)/?$`,
  'i',
)

function isStoryboardRequest(request: IncomingMessage): boolean {
  return (
    request.method === 'POST' &&
    /^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '') &&
    STORYBOARD_PATH.test(request.url?.split('?')[0] ?? '')
  )
}

export function configureVideoBodyParser(app: NestExpressApplication): void {
  app.useBodyParser('json', { type: isStoryboardRequest, limit: '4mb' })
  // 注册自定义 jsonParser 后 Nest 不再自动注册默认解析器，其他接口仍需按原限制处理。
  app.useBodyParser('json')
}
