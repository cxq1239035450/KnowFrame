/**
 * @file 请求客户端测试
 * @description 覆盖查询参数拼接、JSON 与 FormData 请求体构造、成功响应解包、错误响应转换与响应契约校验。
 */
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { ApiError, buildRequestInit, buildUrl, parseResponse } from './request'

describe('buildUrl', () => {
  it('拼接前缀并忽略空参数', () => {
    expect(buildUrl('/tasks', { page: 1, status: undefined, q: '' })).toBe('/api/v1/tasks?page=1')
  })
})

describe('buildRequestInit', () => {
  it('没有请求体时不设置 Content-Type', () => {
    expect(buildRequestInit('GET', undefined)).toEqual({ method: 'GET', signal: undefined })
  })

  it('普通对象按 JSON 发送', () => {
    const init = buildRequestInit('POST', { a: 1 })
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' })
    expect(init.body).toBe('{"a":1}')
  })

  it('FormData 原样发送且不设置 Content-Type', () => {
    const form = new FormData()
    form.append('title', 'demo')
    const init = buildRequestInit('POST', form)
    expect(init.body).toBe(form)
    expect(init.headers).toBeUndefined()
  })
})

describe('parseResponse', () => {
  const schema = z.object({ id: z.string() })

  it('成功时返回 data', () => {
    expect(
      parseResponse(200, { code: 200, msg: 'ok', data: { id: 'a' }, requestId: 'r' }, schema),
    ).toEqual({ id: 'a' })
  })

  it('错误响应转换为 ApiError 并保留 errorCode', () => {
    const payload = {
      code: 404,
      errorCode: 'NOT_FOUND',
      msg: '任务不存在',
      data: null,
      requestId: 'req-1',
      timestamp: new Date().toISOString(),
      path: '/api/v1/tasks/x',
    }
    expect(() => parseResponse(404, payload, schema)).toThrow(
      expect.objectContaining({ status: 404, errorCode: 'NOT_FOUND', message: '任务不存在' }),
    )
  })

  it('data 不符合 schema 时抛出 ApiError', () => {
    expect(() =>
      parseResponse(200, { code: 200, msg: 'ok', data: { id: 1 }, requestId: 'r' }, schema),
    ).toThrow(ApiError)
  })

  it('非约定格式的错误响应也能转换', () => {
    expect(() => parseResponse(502, null, schema)).toThrow(expect.objectContaining({ status: 502 }))
  })
})
