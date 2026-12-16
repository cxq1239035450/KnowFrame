/**
 * @file 分镜请求体解析测试
 * @description 将内存请求流传给 Nest 的 Express 解析器，验证中文长分镜可提交，同时保留其他接口的默认限制。无需监听端口。
 */
import { IncomingMessage, ServerResponse } from 'http'
import { Socket } from 'net'
import { ExpressAdapter } from '@nestjs/platform-express'
import type { Express, Request, Response } from 'express'
import { VIDEO_MAX_SHOT_VISUAL } from '@knowframe/shared'
import { configureVideoBodyParser } from '../video-body-parser.config'

function parse(path: string, body: object): Promise<unknown> {
  const adapter = new ExpressAdapter()
  configureVideoBodyParser({
    useBodyParser: (type: 'json', options?: Record<string, unknown>) =>
      adapter.useBodyParser(type, false, options),
  } as never)
  const server = adapter.getInstance() as Express
  const payload = Buffer.from(JSON.stringify(body))
  const req = new IncomingMessage(new Socket())
  req.url = '/api/v1/video-generations/11111111-1111-4111-8111-111111111111/' + path
  req.method = 'POST'
  req.headers = {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(payload.length),
  }
  return new Promise((resolve, reject) => {
    server.use((request: Request) => resolve(request.body))
    server(req as Request, new ServerResponse(req) as Response, reject)
    req.push(payload)
    // 与 Node 收完请求体的时序一致，让后续解析器跳过已读完的流。
    req.complete = true
    req.push(null)
  })
}

describe('分镜长文本请求', () => {
  const body = {
    shots: Array.from({ length: 120 }, () => ({
      visual: '景'.repeat(VIDEO_MAX_SHOT_VISUAL),
    })),
  }
  it.each([
    'production-reviews',
    'production-checks',
    'clip-preview',
    'clip-runs',
    'compositions',
    'render',
  ])('%s 允许长片中文长分镜', async path => {
    await expect(parse(path, body)).resolves.toEqual(body)
  })

  it('普通接口保留原有 JSON 解析和限制，分镜仍有总体上限', async () => {
    await expect(parse('script', { title: '正常' })).resolves.toEqual({ title: '正常' })
    await expect(parse('script', body)).rejects.toMatchObject({ status: 413 })
    await expect(parse('render', { payload: 'x'.repeat(4_194_304) })).rejects.toMatchObject({
      status: 413,
    })
  })
})
