/**
 * @file ComfyUI 视频生成适配器
 * @description ComfyUI 只执行生成；快照中默认模型与静音（audio 缺省）不写入，保持旧快照哈希；带首帧或参考图时先上传图片（按内容哈希命名并核对字节）再提交图生视频或参考图生视频工作流（上传失败可安全重试），v2 与图生视频结果由 KnowFrame 从受限厂商域名下载后交存储层管理，兼容 v1 文件恢复，付费提交不重试。
 */
import { VideoClipModel, VideoClipResolution, VideoClipStatus } from '@knowframe/shared'
import { IntegrationError } from '../../integration.error'
import { createHash } from 'crypto'
import { z } from 'zod'
import { VideoGenAssetError, VideoGenSubmissionRejectedError } from '../video-gen.error'
import { HistorySchema, QueueSchema, SubmitSchema, type HistoryEntry } from '../comfyui-response'
import {
  downloadHappyWanResult,
  isHappyWanDownloadFailure,
  recoverHappyWanVideo,
} from '../happywan-recovery'
import {
  buildHappyWanWorkflow,
  comfyImageFileName,
  HAPPY_WAN_I2V_VERSION,
  HAPPY_WAN_OUTPUT_NODE,
  HAPPY_WAN_R2V_VERSION,
  HAPPY_WAN_TASK_NODE,
  HAPPY_WAN_WORKFLOW_VERSION,
  HAPPY_WAN_LEGACY_VERSION,
  type HappyWanUploadedImages,
  hasRemoteResult,
} from '../happywan-workflow'
import {
  VideoGenInputSchema,
  VideoGenRequestSchema,
  type VideoGenAssets,
  type VideoGenImageRef,
  type VideoGenInput,
  type VideoGenPort,
  type VideoGenRequest,
  type VideoGenSpec,
  type VideoGenStatus,
} from '../video-gen.port'

const UploadSchema = z.object({ name: z.string().min(1), subfolder: z.string().optional() })

const IMAGE_CONTENT_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
}

function matchesDigest(bytes: Buffer, digest: string): boolean {
  return createHash('sha256').update(bytes).digest('hex') === digest
}

export interface ComfyUiOptions {
  resolution?: VideoClipResolution
  baseUrl: string
  requestTimeoutMs: number
  maxVideoBytes: number
}

export class ComfyUiVideoGenAdapter implements VideoGenPort {
  readonly engine = { id: 'comfyui', label: 'ComfyUI · HappyWan 文生 / 图生 / 参考图生视频' }
  readonly defaults: VideoGenSpec
  private readonly baseUrl: string

  constructor(private readonly options: ComfyUiOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '')
    this.defaults = {
      resolution: options.resolution ?? VideoClipResolution.P720,
      model: VideoClipModel.HAPPYWAN,
    }
  }

  prepare(input: VideoGenInput): VideoGenRequest {
    const { model, audio, ...rest } = VideoGenInputSchema.parse(input)
    return VideoGenRequestSchema.parse({
      ...rest,
      provider: 'comfyui',
      endpoint: this.baseUrl,
      workflowVersion: rest.firstFrame
        ? HAPPY_WAN_I2V_VERSION
        : rest.references
          ? HAPPY_WAN_R2V_VERSION
          : HAPPY_WAN_WORKFLOW_VERSION,
      resolution: rest.resolution ?? this.defaults.resolution,
      // 默认模型不写入快照，保持与旧快照相同的 inputHash，已生成的素材继续复用
      ...(model && model !== VideoClipModel.HAPPYWAN ? { model } : {}),
      // 静音同理：只有开启声音才写入，已有静音素材的 inputHash 保持不变
      ...(audio === true ? { audio: true } : {}),
    })
  }

  async submit(
    request: VideoGenRequest,
    requestId: string,
    assets?: VideoGenAssets,
  ): Promise<string> {
    this.validateRequest(request)
    const uploaded = await this.uploadAssets(request, assets)
    // 不重试 POST；即使连接超时，远端也可能已经创建了付费任务。
    const raw = await this.json('/prompt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: buildHappyWanWorkflow(request, uploaded),
        client_id: requestId,
        extra_data: { knowframe_request_id: requestId },
      }),
    })
    const result = SubmitSchema.safeParse(raw)
    if (!result.success) throw this.error('提交响应缺少任务标识，执行结果待核对', false)
    return result.data.prompt_id
  }

  async findSubmission(request: VideoGenRequest, requestId: string): Promise<string | null> {
    this.validateRequest(request)
    const queue = this.parseQueue(await this.json('/queue'))
    const match = [...queue.queue_running, ...queue.queue_pending].find(
      item => item[3].knowframe_request_id === requestId,
    )
    if (match) return match[1]
    const history = this.parseHistory(await this.json('/history?max_items=200'))
    return (
      Object.entries(history).find(
        ([, entry]) => entry.prompt?.[3].knowframe_request_id === requestId,
      )?.[0] ?? null
    )
  }

  async getStatus(request: VideoGenRequest, externalId: string): Promise<VideoGenStatus> {
    this.validateRequest(request)
    const entry = await this.history(externalId)
    const providerTaskId = entry?.outputs[HAPPY_WAN_TASK_NODE]?.text?.[0]
    if (isHappyWanDownloadFailure(entry))
      return { status: VideoClipStatus.GENERATED, providerTaskId }
    if (entry?.status?.status_str === 'error') {
      return {
        status: VideoClipStatus.FAILED,
        providerTaskId,
        error: 'ComfyUI 工作流执行失败；请在 ComfyUI 核对节点错误与云任务，重新生成将再次计费。',
      }
    }
    if (entry?.status?.completed && entry.status.status_str === 'success') {
      const output = entry.outputs[HAPPY_WAN_OUTPUT_NODE]
      if (
        hasRemoteResult(request.workflowVersion) ? output?.text?.[0] : output?.images?.length
      ) {
        return { status: VideoClipStatus.GENERATED, providerTaskId }
      }
      return {
        status: VideoClipStatus.UNKNOWN,
        providerTaskId,
        error: '工作流已结束但没有预期视频输出，请核对 ComfyUI 记录。',
      }
    }
    const queue = this.parseQueue(await this.json('/queue'))
    const running = [...queue.queue_running, ...queue.queue_pending].some(
      item => item[1] === externalId,
    )
    return running
      ? { status: VideoClipStatus.RUNNING, providerTaskId }
      : {
          status: VideoClipStatus.UNKNOWN,
          providerTaskId,
          error: 'ComfyUI 中未找到可确认的任务状态；不会自动重新付费提交。',
        }
  }

  async getResult(request: VideoGenRequest, externalId: string): Promise<Buffer> {
    this.validateRequest(request)
    const entry = await this.history(externalId)
    const file = entry?.outputs[HAPPY_WAN_OUTPUT_NODE]?.images?.[0]
    const providerTaskId = entry?.outputs[HAPPY_WAN_TASK_NODE]?.text?.[0]
    let response: Response
    if (hasRemoteResult(request.workflowVersion) && entry?.status?.status_str === 'success') {
      try {
        response = await downloadHappyWanResult(
          entry.outputs[HAPPY_WAN_OUTPUT_NODE]?.text?.[0],
          this.options.requestTimeoutMs,
        )
      } catch (error) {
        // 云端临时链接可能已过期，刷新同一任务的链接；绝不重新生成。
        if (!(error instanceof IntegrationError) || !error.retryable || !providerTaskId) throw error
        response = await recoverHappyWanVideo(providerTaskId, {
          json: (path, init) => this.json(path, init),
          timeoutMs: this.options.requestTimeoutMs,
        })
      }
    } else if (providerTaskId && isHappyWanDownloadFailure(entry)) {
      response = await recoverHappyWanVideo(providerTaskId, {
        json: (path, init) => this.json(path, init),
        timeoutMs: this.options.requestTimeoutMs,
      })
    } else {
      if (!file || entry?.status?.status_str !== 'success') throw this.error('视频尚未生成', true)
      if (!file.filename.toLowerCase().endsWith('.mp4')) throw this.error('生成产物不是 MP4', false)
      response = await this.fetch(`/view?${new URLSearchParams(file)}`)
    }
    if (!response.body) throw this.error('视频下载为空', true)
    const chunks: Uint8Array[] = []
    let length = 0
    const reader = response.body.getReader()
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        length += value.byteLength
        if (length > this.options.maxVideoBytes) throw this.error('视频超过下载体积上限', false)
        chunks.push(value)
      }
    } catch (error) {
      await reader.cancel().catch(() => undefined)
      if (error instanceof IntegrationError) throw error
      throw this.error('视频下载中断，可重试下载', true)
    } finally {
      reader.releaseLock()
    }
    const video = Buffer.concat(chunks)
    if (video.length < 12 || video.toString('ascii', 4, 8) !== 'ftyp') {
      throw this.error('生成文件没有有效 MP4 文件头', false)
    }
    return video
  }

  private validateRequest(request: VideoGenRequest): void {
    const input = VideoGenRequestSchema.safeParse(request)
    if (
      !input.success ||
      request.endpoint !== this.baseUrl ||
      request.provider !== 'comfyui' ||
      ![
        HAPPY_WAN_WORKFLOW_VERSION,
        HAPPY_WAN_LEGACY_VERSION,
        HAPPY_WAN_I2V_VERSION,
        HAPPY_WAN_R2V_VERSION,
      ].includes(request.workflowVersion) ||
      (request.workflowVersion === HAPPY_WAN_I2V_VERSION) !== Boolean(request.firstFrame) ||
      (request.workflowVersion === HAPPY_WAN_R2V_VERSION) !== Boolean(request.references?.length)
    ) {
      throw this.error('生成快照与当前 ComfyUI 实例或工作流版本不符，请恢复原配置后核对任务', false)
    }
  }

  /** 先把首帧或参考图上传到 ComfyUI input 目录；失败时还没有提交工作流，可安全重试 */
  private async uploadAssets(
    request: VideoGenRequest,
    assets: VideoGenAssets | undefined,
  ): Promise<HappyWanUploadedImages> {
    if (request.firstFrame) {
      const bytes = assets?.firstFrame
      if (!bytes || !matchesDigest(bytes, request.firstFrame.sha256)) {
        throw new VideoGenAssetError('首帧图片缺失或与生成快照不一致，请重新上传首帧图后再生成', false)
      }
      return { firstFrame: await this.uploadImage(request.firstFrame, bytes, '首帧图片') }
    }
    if (request.references) {
      const provided = assets?.references ?? []
      if (
        provided.length !== request.references.length ||
        request.references.some((ref, index) => {
          const bytes = provided[index]
          return !bytes || !matchesDigest(bytes, ref.sha256)
        })
      ) {
        throw new VideoGenAssetError('参考图缺失或与生成快照不一致，请重新上传参考图后再生成', false)
      }
      const references: string[] = []
      for (const [index, ref] of request.references.entries()) {
        references.push(await this.uploadImage(ref, provided[index] as Buffer, '参考图'))
      }
      return { references }
    }
    return {}
  }

  private async uploadImage(ref: VideoGenImageRef, bytes: Buffer, label: string): Promise<string> {
    const form = new FormData()
    form.append(
      'image',
      new Blob([new Uint8Array(bytes)], { type: IMAGE_CONTENT_TYPES[ref.extension] }),
      comfyImageFileName(ref),
    )
    form.append('type', 'input')
    form.append('overwrite', 'true')
    let raw: unknown
    try {
      raw = await this.json('/upload/image', { method: 'POST', body: form })
    } catch (error) {
      const retryable = error instanceof IntegrationError ? error.retryable : true
      throw new VideoGenAssetError(`${label}上传 ComfyUI 失败，尚未提交生成任务`, retryable)
    }
    const uploaded = UploadSchema.safeParse(raw)
    if (!uploaded.success) throw new VideoGenAssetError('ComfyUI 上传响应格式不符', false)
    const { name: saved, subfolder } = uploaded.data
    return subfolder ? `${subfolder}/${saved}` : saved
  }
  private parseQueue(raw: unknown): ReturnType<typeof QueueSchema.parse> {
    const result = QueueSchema.safeParse(raw)
    if (!result.success) throw this.error('ComfyUI 队列响应格式不符', false)
    return result.data
  }

  private parseHistory(raw: unknown): ReturnType<typeof HistorySchema.parse> {
    const result = HistorySchema.safeParse(raw)
    if (!result.success) throw this.error('ComfyUI 历史响应格式不符', false)
    return result.data
  }

  private async history(externalId: string): Promise<HistoryEntry | undefined> {
    return this.parseHistory(await this.json(`/history/${encodeURIComponent(externalId)}`))[
      externalId
    ]
  }

  private async json(path: string, init?: RequestInit): Promise<unknown> {
    const response = await this.fetch(path, init)
    try {
      return (await response.json()) as unknown
    } catch {
      throw this.error('ComfyUI 返回的 JSON 无效', true)
    }
  }

  private async fetch(path: string, init?: RequestInit): Promise<Response> {
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(this.options.requestTimeoutMs),
      })
      if (!response.ok) {
        await response.body?.cancel()
        if (path === '/prompt' && response.status === 400)
          throw new VideoGenSubmissionRejectedError()
        throw this.error(
          `ComfyUI HTTP ${response.status}，请检查服务与节点配置`,
          response.status >= 500 || response.status === 429,
        )
      }
      return response
    } catch (error) {
      if (error instanceof IntegrationError) throw error
      throw this.error('ComfyUI 连接失败或超时；提交阶段的执行结果需核对', true)
    }
  }

  private error(message: string, retryable: boolean): IntegrationError {
    return new IntegrationError('video-gen', message, retryable)
  }
}
