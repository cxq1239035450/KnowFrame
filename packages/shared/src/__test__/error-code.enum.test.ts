/**
 * @file 工作空间错误码契约测试
 * @description 固定客户端识别未认证与未授权响应所使用的公开值。
 */
import { expect, it } from 'vitest'
import { ErrorCode } from '../index'

it('公开稳定的工作空间错误码', () => {
  expect(ErrorCode.WORKSPACE_KEY_INVALID).toBe('WORKSPACE_KEY_INVALID')
  expect(ErrorCode.WORKSPACE_ACCESS_DENIED).toBe('WORKSPACE_ACCESS_DENIED')
})
