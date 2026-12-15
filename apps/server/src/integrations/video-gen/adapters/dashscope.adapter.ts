/**
 * @file 百炼 HappyWan 视频直连适配器
 * @description 仅向配置的工作空间异步提交一次，按厂商任务号查询和下载。图片仅在提交时编码，凭据与临时地址不进入快照。
 */
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { VideoClipModel, VideoClipStatus } from '@knowframe/shared'
import { describeNetworkError, IntegrationError } from '../../integration.error'
import { downloadHappyWanResult } from '../happywan-recovery'
import { readVideoResult } from '../video-result'
import { VideoGenAssetError, VideoGenSubmissionRejectedError } from '../video-gen.error'
import {
  HAPPYWAN_CAPABILITIES,
  VideoGenRequestSchema,
  resolveVideoGenSpec,
  type VideoGenAssets,
  type VideoGenImageRef,
  type VideoGenInput,
  type VideoGenPort,
  type VideoGenRequest,
  type VideoGenSpec,
  type VideoGenStatus,
} from '../video-gen.port'

const VERSION = 'dashscope-happywan-v1'
const TaskIdSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/)
const SubmissionSchema = z.object({ output: z.object({ task_id: TaskIdSchema }) })
const TaskSchema = z.object({
  output: z.object({
    task_id: TaskIdSchema,
    task_status: z.enum(['PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELED', 'UNKNOWN']),
    video_url: z.string().optional(),
  }),
})
interface DashScopeOptions {
  endpoint: string
  apiKey: string
  resolution: VideoGenSpec['resolution']
  requestTimeoutMs: number
  /** 结果存放在百炼 OSS，跨区下载可能只有几十 KB/s，需与查单超时分开配置 */
  downloadTimeoutMs: number
  maxVideoBytes: number
}
function imageUrl(ref: VideoGenImageRef, bytes?: Buffer): string {
  if (!bytes?.length || createHash('sha256').update(bytes).digest('hex') !== ref.sha256)
    throw new VideoGenAssetError('百炼输入图片缺失或与快照不一致', false)
  const mime = ref.extension === 'jpg' ? 'jpeg' : ref.extension
  return 'data:image/' + mime + ';base64,' + bytes.toString('base64')
}
function buildBody(request: VideoGenRequest, assets?: VideoGenAssets): string {
  const { model, resolution } = resolveVideoGenSpec(request)
  if (
    (assets?.references?.length ?? 0) !== (request.references?.length ?? 0) ||
    Boolean(assets?.firstFrame) !== Boolean(request.firstFrame)
  )
    throw new VideoGenAssetError('百炼输入图片数量与快照不一致', false)
  const media = request.firstFrame
    ? [{ type: 'first_frame', url: imageUrl(request.firstFrame, assets?.firstFrame) }]
    : request.references?.map((ref, i) => ({
        type: 'reference_image',
        url: imageUrl(ref, assets?.references?.[i]),
      }))
  return JSON.stringify({
    model,
    input: { prompt: request.description, media },
    parameters: {
      resolution,
      ratio: request.aspectRatio,
      duration: request.durationSec,
      audio: request.audio ?? false,
      reference_task_type: request.references ? 'reference' : 'auto',
    },
  })
}

export class DashScopeVideoGenAdapter implements VideoGenPort {
  readonly engine = { id: 'dashscope', label: '阿里云百炼 · HappyWan 直连' }
  readonly defaults: VideoGenSpec
  readonly capabilities = HAPPYWAN_CAPABILITIES
  constructor(private readonly options: DashScopeOptions) {
    this.defaults = { resolution: options.resolution, model: VideoClipModel.HAPPYWAN }
  }
  prepare(input: VideoGenInput): VideoGenRequest {
    return VideoGenRequestSchema.parse({
      ...input,
      provider: 'dashscope',
      endpoint: this.options.endpoint,
      workflowVersion: VERSION,
      resolution: input.resolution ?? this.defaults.resolution,
      model: input.model ?? this.defaults.model,
      audio: input.audio ?? false,
    })
  }
  private validate(request: VideoGenRequest): void {
    if (
      !VideoGenRequestSchema.safeParse(request).success ||
      request.provider !== 'dashscope' ||
      request.workflowVersion !== VERSION ||
      request.endpoint !== this.options.endpoint
    )
      throw new IntegrationError('video-gen', '百炼任务快照与当前工作空间或版本不符', false)
  }
  async submit(
    request: VideoGenRequest,
    _requestId: string,
    assets?: VideoGenAssets,
  ): Promise<string> {
    this.validate(request)
    const data = await this.call(
      '/services/aigc/video-generation/video-synthesis',
      buildBody(request, assets),
    )
    const parsed = SubmissionSchema.safeParse(data)
    if (!parsed.success)
      throw new IntegrationError('video-gen', '百炼未返回有效任务号，请核对原提交', false)
    return parsed.data.output.task_id
  }
  async findSubmission(request: VideoGenRequest): Promise<null> {
    this.validate(request)
    // 本地 requestKey 无法反查厂商 task_id，交由上层标记 UNKNOWN，禁止重复扣费。
    return null
  }
  private async query(
    request: VideoGenRequest,
    id: string,
  ): Promise<z.infer<typeof TaskSchema>['output']> {
    this.validate(request)
    if (!TaskIdSchema.safeParse(id).success)
      throw new IntegrationError('video-gen', '百炼任务号无效', false)
    const result = TaskSchema.safeParse(await this.call('/tasks/' + id))
    if (!result.success || result.data.output.task_id !== id)
      throw new IntegrationError('video-gen', '百炼任务响应不匹配', false)
    return result.data.output
  }
  async getStatus(request: VideoGenRequest, id: string): Promise<VideoGenStatus> {
    const { task_status: status } = await this.query(request, id)
    const providerTaskId = id
    switch (status) {
      case 'PENDING':
      case 'RUNNING':
        return { providerTaskId, status: VideoClipStatus.RUNNING }
      case 'SUCCEEDED':
        return { providerTaskId, status: VideoClipStatus.GENERATED }
      case 'FAILED':
      case 'CANCELED':
        return {
          providerTaskId,
          status: VideoClipStatus.FAILED,
          error: '百炼生成失败或已取消，请在控制台核对任务',
        }
      case 'UNKNOWN':
        return {
          providerTaskId,
          status: VideoClipStatus.UNKNOWN,
          error: '百炼任务不存在或已过查询有效期',
        }
    }
  }
  async getResult(request: VideoGenRequest, id: string): Promise<Buffer> {
    const task = await this.query(request, id)
    if (task.task_status !== 'SUCCEEDED')
      throw new IntegrationError('video-gen', '百炼视频尚不可下载', false)
    return readVideoResult(
      await downloadHappyWanResult(task.video_url, this.options.downloadTimeoutMs),
      this.options.maxVideoBytes,
    )
  }
  private async call(path: string, body?: string): Promise<unknown> {
    const submitting = body !== undefined
    try {
      const response = await fetch(this.options.endpoint + '/api/v1' + path, {
        method: submitting ? 'POST' : 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(this.options.requestTimeoutMs),
        headers: {
          Authorization: 'Bearer ' + this.options.apiKey,
          ...(submitting
            ? { 'Content-Type': 'application/json', 'X-DashScope-Async': 'enable' }
            : {}),
        },
        body,
      })
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined)
        if (submitting && [400, 401, 403, 404, 413, 422, 429].includes(response.status))
          throw new VideoGenSubmissionRejectedError('百炼拒绝提交，HTTP ' + response.status)
        throw new IntegrationError(
          'video-gen',
          '百炼请求失败，HTTP ' + response.status,
          !submitting && (response.status >= 500 || [408, 429].includes(response.status)),
        )
      }
      return await response.json()
    } catch (error) {
      if (error instanceof IntegrationError) throw error
      throw new IntegrationError(
        'video-gen',
        submitting
          ? '百炼提交结果未知，请核对原任务'
          : '百炼查询超时或响应异常：' + describeNetworkError(error),
        !submitting,
        { cause: error },
      )
    }
  }
}
