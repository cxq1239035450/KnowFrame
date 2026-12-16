/**
 * @file 开发代理端口测试
 * @description 验证 Vite 读取当前模式的代理配置，缺省时沿用 IPv4 回环地址。
 */
import { expect, it, vi } from 'vitest'
import { loadEnv } from 'vite'
import config from '../../vite.config'

vi.mock('vite', async importOriginal => ({
  ...(await importOriginal<typeof import('vite')>()),
  loadEnv: vi.fn(),
}))

it.each([
  ['http://127.0.0.1:3110', 'http://127.0.0.1:3110'],
  ['', 'http://127.0.0.1:3100'],
])('开发代理读取本地配置 %s', async (target, expected) => {
  vi.mocked(loadEnv).mockReturnValue({ VITE_API_PROXY_TARGET: target })
  if (typeof config !== 'function') throw new Error('需要按模式读取 Vite 配置')
  const options = await config({ command: 'serve', mode: 'development' })
  expect(options.server?.proxy?.['/api']).toMatchObject({ target: expected, xfwd: true })
})
