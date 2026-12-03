/**
 * @file 共享包构建配置
 * @description 同时输出 ESM（供 Vite 前端）与 CJS（供 Nest 后端）两种格式及类型声明。
 */
import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  target: 'es2023',
})
