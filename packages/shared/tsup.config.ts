/**
 * @file 共享包构建配置
 * @description 同时输出 ESM（供 Vite 前端）与 CJS（供 Nest 后端）两种格式及类型声明。
 */
import { defineConfig } from 'tsup'

export default defineConfig(options => ({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  // watch 启动时清空 dist 会删掉类型声明，与 pnpm dev 中同时启动的后端编译竞争，导致后端报找不到类型
  clean: !options.watch,
  sourcemap: true,
  target: 'es2023',
}))
