/**
 * @file Vite 配置
 * @description 配置 React 插件、@ 路径别名、生产构建基础依赖分包、IPv4 局域网访问，以及开发环境把 /api 与客户端来源转发到 NestJS 后端。
 */
import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /[\\/]node_modules[\\/](react|react-dom|react-is|scheduler|react-router)[\\/]/,
              priority: 40,
            },
            {
              name: 'vendor-data',
              test: /[\\/]node_modules[\\/](@tanstack[\\/]react-query|@tanstack[\\/]query-core|zod)[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-antd',
              test: /[\\/]node_modules[\\/](antd|@ant-design|@rc-component|rc-[^\\/]+|dayjs)[\\/]/,
              tags: ['$initial'],
              priority: 25,
            },
            {
              name: 'vendor-recharts',
              test: /[\\/]node_modules[\\/](recharts|victory-vendor)[\\/]/,
              priority: 20,
            },
          ],
        },
      },
    },
  },
  server: {
    // 监听所有 IPv4 网卡，支持本机和局域网访问，同时避免 localhost 绑定到 ::1
    host: '0.0.0.0',
    // 代理同样固定 IPv4：本机 ::1 回环连接会被拒绝（EACCES），用 localhost 会先尝试 ::1
    port: 5180,
    strictPort: true,
    proxy: {
      '/api': {
        target:
          loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), 'VITE_API_PROXY_TARGET')
            .VITE_API_PROXY_TARGET || 'http://127.0.0.1:3100',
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
}))
