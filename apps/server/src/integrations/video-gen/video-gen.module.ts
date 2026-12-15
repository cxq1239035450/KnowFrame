/**
 * @file 视频生成能力模块
 * @description 新任务使用当前适配器，历史查询和下载遵循原快照，禁止自动跨通道重提或降级到模拟结果。
 */
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { IntegrationError } from '../integration.error'
import {
  HAPPYWAN_CAPABILITIES,
  VIDEO_GEN_PORT,
  type VideoGenPort,
  type VideoGenRequest,
} from './video-gen.port'
import { ComfyUiVideoGenAdapter } from './adapters/comfyui.adapter'
import { DashScopeVideoGenAdapter } from './adapters/dashscope.adapter'

export function createVideoGenerator(config: ConfigService<Env, true>): VideoGenPort {
  const provider = config.get('VIDEO_GEN_PROVIDER', { infer: true })
  const adapters: Partial<Record<VideoGenRequest['provider'], VideoGenPort>> = {}
  if (!provider) {
    const unavailable = (): never => {
      throw new IntegrationError('video-gen', '尚未配置视频生成服务', false)
    }
    return {
      engine: { id: 'disabled', label: '未启用镜头生成' },
      defaults: null,
      capabilities: HAPPYWAN_CAPABILITIES,
      prepare: unavailable,
      submit: unavailable,
      findSubmission: unavailable,
      getStatus: unavailable,
      getResult: unavailable,
    }
  }
  const baseUrl = config.get('COMFYUI_API_URL', { infer: true })
  if (
    baseUrl &&
    /^https?:\/\//.test(baseUrl) &&
    !new URL(baseUrl).username &&
    !new URL(baseUrl).password
  )
    adapters.comfyui = new ComfyUiVideoGenAdapter({
      baseUrl,
      resolution: config.get('COMFYUI_VIDEO_RESOLUTION', { infer: true }),
      requestTimeoutMs: config.get('COMFYUI_REQUEST_TIMEOUT_MS', { infer: true }),
      maxVideoBytes: config.get('COMFYUI_MAX_VIDEO_BYTES', { infer: true }),
    })
  const endpoint = config.get('DASHSCOPE_VIDEO_ENDPOINT', { infer: true })
  const apiKey = config.get('DASHSCOPE_API_KEY', { infer: true })
  if (endpoint && apiKey)
    adapters.dashscope = new DashScopeVideoGenAdapter({
      endpoint,
      apiKey,
      resolution: config.get('DASHSCOPE_VIDEO_RESOLUTION', { infer: true }),
      requestTimeoutMs: config.get('DASHSCOPE_VIDEO_TIMEOUT_MS', { infer: true }),
      downloadTimeoutMs: config.get('DASHSCOPE_VIDEO_DOWNLOAD_TIMEOUT_MS', { infer: true }),
      maxVideoBytes: config.get('DASHSCOPE_MAX_VIDEO_BYTES', { infer: true }),
    })
  function resolve(id: VideoGenRequest['provider']): VideoGenPort {
    const adapter = adapters[id]
    if (!adapter)
      throw new IntegrationError('video-gen', '原视频生成服务未配置，请恢复对应配置', false)
    return adapter
  }
  const current = resolve(provider)
  return {
    engine: current.engine,
    defaults: current.defaults,
    capabilities: current.capabilities,
    prepare: input => current.prepare(input),
    async submit(request, key, assets) {
      if (request.provider !== provider)
        throw new IntegrationError('video-gen', '生成通道已切换，请核对原任务', false)
      return current.submit(request, key, assets)
    },
    async findSubmission(request, key) {
      return resolve(request.provider).findSubmission(request, key)
    },
    async getStatus(request, id) {
      return resolve(request.provider).getStatus(request, id)
    },
    async getResult(request, id) {
      return resolve(request.provider).getResult(request, id)
    },
  }
}
@Module({
  providers: [
    { provide: VIDEO_GEN_PORT, inject: [ConfigService], useFactory: createVideoGenerator },
  ],
  exports: [VIDEO_GEN_PORT],
})
export class VideoGenModule {}
