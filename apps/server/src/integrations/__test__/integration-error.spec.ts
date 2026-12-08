/**
 * @file 外部能力错误工具测试
 * @description 验证 describeNetworkError 能从 fetch 的笼统错误中取出错误码与地址并给出中文原因，覆盖真实的连接被拒、多地址连接的 AggregateError 与普通错误。
 */
import { createServer } from 'net'
import { describeNetworkError } from '../integration.error'

async function closedPort(): Promise<number> {
  const server = createServer()
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('无法获取端口')
  await new Promise<void>(resolve => server.close(() => resolve()))
  return address.port
}

describe('describeNetworkError', () => {
  it('真实连接被拒时给出原因、错误码与地址', async () => {
    const port = await closedPort()
    const error = await fetch(`http://127.0.0.1:${port}/`).catch((e: unknown) => e)
    expect(describeNetworkError(error)).toBe(
      `连接被拒绝，服务可能未启动或端口不对（ECONNREFUSED 127.0.0.1:${port}）`,
    )
  })

  it('多地址连接失败时取第一个子错误', () => {
    const inner = Object.assign(new Error('connect ETIMEDOUT'), {
      code: 'ETIMEDOUT',
      address: '10.0.0.1',
      port: 443,
    })
    const error = new TypeError('fetch failed', { cause: new AggregateError([inner]) })
    expect(describeNetworkError(error)).toBe('连接超时（ETIMEDOUT 10.0.0.1:443）')
  })

  it('未知错误码与没有错误码的错误', () => {
    const unknown = new TypeError('fetch failed', {
      cause: Object.assign(new Error('x'), { code: 'EWHAT' }),
    })
    expect(describeNetworkError(unknown)).toBe('网络错误（EWHAT）')
    expect(describeNetworkError(new TypeError('fetch failed'))).toBe('fetch failed')
    expect(describeNetworkError('boom')).toBe('boom')
  })
})
