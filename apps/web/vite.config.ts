/**
 * @file Vite 配置
 * @description 配置 React 插件、@ 路径别名，以及开发环境把 /api 代理到 NestJS 后端。
 */
import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    // Windows 上 localhost 可能只绑定 ::1，部分浏览器只走 IPv4，固定 IPv4 避免连接被拒
    host: '127.0.0.1',
    // 代理同样固定 IPv4：本机 ::1 回环连接会被拒绝（EACCES），用 localhost 会先尝试 ::1
    port: 5180,
    strictPort: true,
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET ?? 'http://127.0.0.1:3100',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
