/**
 * @file Vite 配置
 * @description 配置 React 插件、@ 路径别名、IPv4 局域网访问，以及开发环境把 /api 与客户端来源转发到 NestJS 后端。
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
    // 监听所有 IPv4 网卡，支持本机和局域网访问，同时避免 localhost 绑定到 ::1
    host: '0.0.0.0',
    // 代理同样固定 IPv4：本机 ::1 回环连接会被拒绝（EACCES），用 localhost 会先尝试 ::1
    port: 5180,
    strictPort: true,
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET ?? 'http://127.0.0.1:3100',
        changeOrigin: true,
        // 服务端需要区分本机开发者和通过开发代理访问的局域网用户。
        xfwd: true,
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    testTimeout: 15000,
  },
})
