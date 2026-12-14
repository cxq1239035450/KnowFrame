/**
 * @file 镜头生成离线测试替身
 * @description 确定性返回任务与占位 MP4 文件头供离线状态测试，快照与 ComfyUI 一致只在开启声音时记录 audio；不注册到运行时。
 */
import { VideoClipStatus } from '@knowframe/shared'
import {
  HAPPYWAN_CAPABILITIES,
  VideoGenRequestSchema,
  type VideoGenInput,
  type VideoGenPort,
  type VideoGenRequest,
  type VideoGenStatus,
} from '@integrations/video-gen/video-gen.port'

export class MockVideoGenAdapter implements VideoGenPort {
  readonly engine = { id: 'mock', label: '模拟镜头生成' }
  readonly defaults = null
  readonly capabilities = HAPPYWAN_CAPABILITIES
  prepare(input: VideoGenInput): VideoGenRequest {
    const { audio, ...rest } = input
    return VideoGenRequestSchema.parse({
      ...rest,
      ...(audio === true ? { audio: true } : {}),
      provider: 'mock',
      endpoint: 'mock',
      workflowVersion: 'mock-v1',
    })
  }
  async submit(_request: VideoGenRequest, requestId: string): Promise<string> {
    return requestId
  }
  async findSubmission(_request: VideoGenRequest, requestId: string): Promise<string | null> {
    return requestId
  }
  async getStatus(): Promise<VideoGenStatus> {
    return { status: VideoClipStatus.GENERATED }
  }
  async getResult(): Promise<Buffer> {
    return Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(12)])
  }
}
