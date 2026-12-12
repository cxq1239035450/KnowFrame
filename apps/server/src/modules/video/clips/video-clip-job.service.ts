/**
 * @file 镜头素材执行服务
 * @description 在独立队列生成和保存素材；先把宽高比超出模型范围的配图补边（见 clip-image-fitter），提交前持久化 submitting，图生视频与参考图生视频提交时从存储读取首帧或参考图（图片准备失败时退回 pending，可安全重提），重启后只核对已有提交；下载失败不重新付费生成。返回给合成器的素材带 hasAudio（取自生成快照 audio）。
 */
import { setTimeout as delay } from 'timers/promises'
import { Inject, Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Repository } from 'typeorm'
import { VideoClipStatus, VideoGenerationStatus } from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { BusinessException } from '@exceptions/business.exception'
import { IntegrationError } from '@integrations/integration.error'
import {
  VideoGenAssetError,
  VideoGenSubmissionRejectedError,
} from '@integrations/video-gen/video-gen.error'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import {
  VIDEO_GEN_PORT,
  VideoGenRequestSchema,
  type VideoGenAssets,
  type VideoGenPort,
  type VideoGenRequest,
} from '@integrations/video-gen/video-gen.port'
import { VideoClipEntity } from '../entities/video-clip.entity'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { ComposeClip } from '../compose/clip-composer'
import { ClipImageFitter } from './clip-image-fitter'
import type { ClipImageRef, ClipPlanAssets } from './clip-plan'
import { VideoClipService } from './video-clip.service'

const UNFINISHED_STATUSES = Object.values(VideoClipStatus).filter(
  status => status !== VideoClipStatus.SUCCEEDED,
)

@Injectable()
export class VideoClipJobService {
  constructor(
    @InjectRepository(VideoClipEntity) private readonly clips: Repository<VideoClipEntity>,
    @InjectRepository(VideoGenerationEntity)
    private readonly generations: Repository<VideoGenerationEntity>,
    @Inject(VIDEO_GEN_PORT) private readonly generator: VideoGenPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    private readonly service: VideoClipService,
    private readonly config: ConfigService<Env, true>,
    private readonly fitter: ClipImageFitter,
  ) {}

  async generate(
    generation: VideoGenerationEntity,
    assets: ClipPlanAssets,
  ): Promise<ComposeClip[]> {
    const clips = await this.service.prepare(
      generation,
      await this.fitter.fitAssets(generation.id, assets),
    )
    const result: ComposeClip[] = []
    for (const clip of clips) {
      await this.assertCurrent(generation)
      const video = await this.execute(clip, generation)
      result.push({
        clipId: clip.id,
        shotIndex: clip.shotIndex,
        video,
        hasAudio: clip.request.audio === true,
      })
    }
    return result
  }

  /** 剪辑只读已入库素材，存储丢失时禁止回退到付费生成。 */
  async loadForEdit(generation: VideoGenerationEntity): Promise<ComposeClip[]> {
    if (!generation.edit) throw BusinessException.invalidState('缺少剪辑快照')
    const sources = await this.service.editSources(generation, generation.edit)
    const clips: ComposeClip[] = []
    for (const row of sources) {
      const video = row.storageKey && (await this.storage.get(row.storageKey))
      if (!video) throw BusinessException.invalidState('原始镜头文件已丢失，请更换素材')
      clips.push({ shotIndex: row.shotIndex, video, hasAudio: row.request.audio === true })
    }
    return clips
  }

  private async loadImage(ref: ClipImageRef, label: string): Promise<Buffer> {
    const bytes = await this.storage.get(ref.key)
    if (!bytes) throw new VideoGenAssetError(`${label}不存在：${ref.key}`, false)
    return bytes
  }

  private async loadAssets(request: VideoGenRequest): Promise<VideoGenAssets> {
    if (request.firstFrame)
      return { firstFrame: await this.loadImage(request.firstFrame, '首帧图片') }
    if (request.references) {
      const references: Buffer[] = []
      for (const ref of request.references) references.push(await this.loadImage(ref, '参考图'))
      return { references }
    }
    return {}
  }

  private async assertCurrent(generation: VideoGenerationEntity): Promise<void> {
    const current = await this.generations.findOne({
      where: {
        id: generation.id,
        attempt: generation.attempt,
        status: VideoGenerationStatus.RENDERING,
      },
    })
    if (!current) throw BusinessException.invalidState('渲染已被新任务取代，停止提交后续镜头')
  }

  private async execute(clip: VideoClipEntity, generation: VideoGenerationEntity): Promise<Buffer> {
    const parsed = VideoGenRequestSchema.safeParse(clip.request)
    if (!parsed.success) throw BusinessException.invalidState('镜头请求快照无效，不能恢复')
    const request = parsed.data
    if (clip.storageKey) {
      const saved = await this.storage.get(clip.storageKey)
      if (saved) return saved
    }
    if (clip.status === VideoClipStatus.FAILED)
      throw BusinessException.invalidState(clip.error ?? '镜头生成失败，请明确选择重新生成')
    let externalId = clip.externalId
    if (!externalId && clip.status === VideoClipStatus.PENDING) {
      const claimed = await this.clips.update(
        { id: clip.id, status: VideoClipStatus.PENDING },
        { status: VideoClipStatus.SUBMITTING },
      )
      if (!claimed.affected)
        throw BusinessException.invalidState('镜头正在由另一个执行器提交，请稍后恢复')
      try {
        externalId = await this.generator.submit(
          request,
          clip.requestKey,
          await this.loadAssets(request),
        )
        await this.clips.update(
          { id: clip.id, status: VideoClipStatus.SUBMITTING },
          { externalId, status: VideoClipStatus.RUNNING, error: null },
        )
      } catch (error) {
        if (error instanceof VideoGenAssetError) {
          // 工作流还没有提交，退回 pending，之后可以安全地重新提交
          await this.clips.update(
            { id: clip.id, status: VideoClipStatus.SUBMITTING },
            { status: VideoClipStatus.PENDING, error: error.message },
          )
          throw error
        }
        if (error instanceof VideoGenSubmissionRejectedError) {
          await this.clips.update(
            { id: clip.id, status: VideoClipStatus.SUBMITTING },
            { status: VideoClipStatus.FAILED, error: error.message },
          )
          throw error
        }
        await this.clips.update(
          { id: clip.id, status: VideoClipStatus.SUBMITTING },
          {
            status: VideoClipStatus.UNKNOWN,
            error: '提交结果待核对；再次合成会查询原任务，不会自动重复提交。',
          },
        )
        throw BusinessException.invalidState('镜头提交结果待核对，请稍后恢复查询')
      }
    }
    if (!externalId) {
      externalId = await this.generator.findSubmission(request, clip.requestKey)
      if (!externalId) {
        await this.clips.update(
          { id: clip.id, status: In(UNFINISHED_STATUSES) },
          {
            status: VideoClipStatus.UNKNOWN,
            error: '队列与最近历史中未找到原提交，请在 ComfyUI 核对；自动重提已阻止。',
          },
        )
        throw BusinessException.invalidState('未能确认原镜头提交，请在 ComfyUI 核对后处理')
      }
      await this.clips.update(
        { id: clip.id, status: In(UNFINISHED_STATUSES) },
        { externalId, status: VideoClipStatus.RUNNING, error: null },
      )
    }
    const deadline = Date.now() + this.config.get('COMFYUI_GENERATION_TIMEOUT_MS', { infer: true })
    let consecutiveErrors = 0
    while (Date.now() < deadline) {
      await this.assertCurrent(generation)
      try {
        const state = await this.generator.getStatus(request, externalId)
        await this.clips.update(
          { id: clip.id, status: In(UNFINISHED_STATUSES) },
          {
            status: state.status,
            providerTaskId: state.providerTaskId ?? clip.providerTaskId,
            error: state.error ?? null,
          },
        )
        if (state.status === VideoClipStatus.GENERATED) {
          const video = await this.generator.getResult(request, externalId)
          const storageKey = `video-studio/clips/${generation.id}/${clip.id}.mp4`
          await this.storage.put({ key: storageKey, body: video, contentType: 'video/mp4' })
          await this.clips.update(
            { id: clip.id, status: In(UNFINISHED_STATUSES) },
            { storageKey, status: VideoClipStatus.SUCCEEDED, error: null },
          )
          return video
        }
        if (state.status === VideoClipStatus.FAILED || state.status === VideoClipStatus.UNKNOWN) {
          throw BusinessException.invalidState(state.error ?? '镜头生成未成功')
        }
        consecutiveErrors = 0
      } catch (error) {
        if (!(error instanceof IntegrationError) || !error.retryable || ++consecutiveErrors >= 3) {
          if (error instanceof IntegrationError)
            await this.clips.update(
              { id: clip.id, status: In(UNFINISHED_STATUSES) },
              { error: error.message },
            )
          throw error
        }
      }
      await delay(this.config.get('COMFYUI_POLL_INTERVAL_MS', { infer: true }))
    }
    await this.clips.update(
      { id: clip.id, status: In(UNFINISHED_STATUSES) },
      { error: '等待超时；原任务可能仍在执行，重新合成会继续查询。' },
    )
    throw BusinessException.invalidState('镜头生成等待超时，可恢复查询，不会重新付费提交')
  }
}
