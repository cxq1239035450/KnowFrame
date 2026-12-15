/**
 * @file 镜头素材执行服务
 * @description 在独立队列生成和保存素材，提交前持久化 submitting，重启后只核对已有提交，优先采用原任务的已完成状态，通过镜头行锁互斥下载，下载中断后可按原任务恢复；查单短暂失败在容忍时长内持续重试。先查单再按上游依赖并发，生成与剪辑从同一快照读取范围和原声设置。另为中断巡检提供单次查单取回，不推进生成任务状态。
 */
import { buffer } from 'stream/consumers'
import { setTimeout as delay } from 'timers/promises'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { In, IsNull, Repository } from 'typeorm'
import {
  VIDEO_SEGMENT_MAX_SEC,
  videoClipSegments,
  VideoClipStatus,
  VideoGenerationStatus,
} from '@knowframe/shared'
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
  type VideoGenStatus,
} from '@integrations/video-gen/video-gen.port'
import { VideoClipEntity } from '../entities/video-clip.entity'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { ComposeClip } from '../compose/clip-composer'
import { toErrorMessage } from '../studio/video-studio.jobs'
import { extractTailFrame, tailFrameKey } from '../media/tail-frame'
import { sha256 } from '@utils/hash.util'
import { scheduleClips } from './clip-scheduler'
import { ClipImageFitter } from './clip-image-fitter'
import { assertNewShotApproved } from './clip-selection'
import type { ClipImageRef, ClipPlanAssets } from './clip-plan'
import { VideoClipService } from './video-clip.service'

const UNFINISHED_STATUSES = Object.values(VideoClipStatus).filter(
  status => status !== VideoClipStatus.SUCCEEDED,
)

const REUSED_CLIPS = new WeakSet<ComposeClip>()

function composeClip(
  row: VideoClipEntity,
  video: ComposeClip['video'],
  reused = false,
): ComposeClip {
  const clip: ComposeClip = {
    clipId: row.id,
    shotIndex: row.shotIndex,
    shotEndIndex: row.request.shotEndIndex,
    video,
    hasAudio: row.request.audio === true,
  }
  if (reused) REUSED_CLIPS.add(clip)
  return clip
}

@Injectable()
export class VideoClipJobService {
  private readonly logger = new Logger(VideoClipJobService.name)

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
    approvedNewShotIndices?: number[],
    parallelism = 1,
  ): Promise<ComposeClip[]> {
    await this.assertCurrent(generation)
    const fittedAssets = await this.fitter.fitAssets(generation.id, assets)
    await this.assertCurrent(generation)
    if (
      generation.durationSec > VIDEO_SEGMENT_MAX_SEC ||
      videoClipSegments(generation.shots, generation.clipSplitMode).length > 8
    )
      approvedNewShotIndices ??= []
    const clips = await this.service.prepare(generation, fittedAssets, approvedNewShotIndices)
    return scheduleClips<VideoClipEntity, ComposeClip>(
      clips,
      parallelism,
      async (clip, previous, stopped) => {
        await this.assertCurrent(generation)
        const wasReused = clip.status === VideoClipStatus.SUCCEEDED && Boolean(clip.storageKey)
        const video = await this.execute(
          clip,
          generation,
          approvedNewShotIndices,
          previous,
          stopped,
        )
        return composeClip(
          clip,
          this.lazySource(clip, generation, clips.length) ?? video,
          wasReused,
        )
      },
    )
  }

  retainSelectedClipIds(
    generation: VideoGenerationEntity,
    generated: readonly ComposeClip[],
    previousClipIds?: readonly string[],
  ): Promise<{ clipIds: string[]; upgradedFromSilent: boolean }> {
    return this.service.retainSelectedClipIds(
      generation,
      generated.map(clip => ({ ...clip, reused: REUSED_CLIPS.has(clip) })),
      previousClipIds,
    )
  }

  private lazySource(
    row: VideoClipEntity,
    generation: VideoGenerationEntity,
    count: number,
  ): ComposeClip['video'] | undefined {
    const key = row.storageKey
    if (!key || (count <= 8 && !(generation.durationSec > VIDEO_SEGMENT_MAX_SEC))) return
    const storage = this.storage
    return async () => {
      const stream = await storage.getStream(key)
      if (!stream) throw BusinessException.invalidState('原始镜头文件已丢失，请更换素材')
      return stream
    }
  }

  /** 剪辑只读已入库素材，存储丢失时禁止回退到付费生成。 */
  async loadForEdit(generation: VideoGenerationEntity): Promise<ComposeClip[]> {
    if (!generation.edit) throw BusinessException.invalidState('缺少剪辑快照')
    const sources = await this.service.editSources(generation, generation.edit)
    const clips: ComposeClip[] = []
    for (const row of sources) {
      const video =
        this.lazySource(row, generation, sources.length) ??
        (row.storageKey && (await this.storage.get(row.storageKey)))
      if (!video) throw BusinessException.invalidState('原始镜头文件已丢失，请更换素材')
      clips.push(composeClip(row, video))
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

  private async execute(
    clip: VideoClipEntity,
    generation: VideoGenerationEntity,
    approvedNewShotIndices: number[] | undefined,
    previous: ComposeClip | undefined,
    stopped: () => boolean,
  ): Promise<Buffer> {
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
      assertNewShotApproved(clip.shotIndex, approvedNewShotIndices, clip.request.shotEndIndex)
      // 读取素材时尚未向模型提交请求，存储超时或进程中断都可以安全重试。
      let assets: VideoGenAssets
      try {
        if (clip.request.previousClipId) {
          const frame = request.firstFrame ?? request.references?.at(-1)
          if (!previous || previous.clipId !== clip.request.previousClipId || !frame)
            throw BusinessException.invalidState('上游素材尚未就绪，停止提交后段')
          const from = generation.shots[previous.shotIndex]?.startSec
          const to = generation.shots[previous.shotEndIndex ?? previous.shotIndex]?.endSec
          if (
            from === undefined ||
            to === undefined ||
            frame.key !==
              tailFrameKey(
                generation.id,
                clip.request.previousClipId,
                Math.round((to - from) * 1000),
              )
          )
            throw BusinessException.invalidState('上游素材时长已变化，请重新预览')
          let bytes = await this.storage.get(frame.key)
          if (!bytes) {
            bytes = await extractTailFrame(
              typeof previous.video === 'function'
                ? await buffer(await previous.video())
                : previous.video,
              Math.round((to - from) * 1000),
              this.config.get('FFMPEG_PATH', { infer: true }),
            )
            await this.storage.put({ key: frame.key, body: bytes, contentType: 'image/png' })
          }
          frame.sha256 = sha256(bytes)
        }
        assets = await this.loadAssets(request)
      } catch (error) {
        await this.clips.update(
          { id: clip.id, status: VideoClipStatus.PENDING },
          { error: toErrorMessage(error) },
        )
        throw error
      }
      await this.assertCurrent(generation)
      if (stopped()) throw BusinessException.invalidState('其他片段执行失败，暂停新提交')
      const claimed = await this.clips.update(
        { id: clip.id, status: VideoClipStatus.PENDING },
        {
          status: VideoClipStatus.SUBMITTING,
          error: null,
          ...(clip.request.previousClipId && { request: { ...clip.request, ...request } }),
        },
      )
      if (!claimed.affected)
        throw BusinessException.invalidState('镜头正在由另一个执行器提交，请稍后恢复')
      try {
        externalId = await this.generator.submit(request, clip.requestKey, assets)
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
            error: '提交结果待核对。按原参数恢复生成会查询原任务，不会自动重复提交。',
          },
        )
        throw BusinessException.invalidState('镜头提交结果待核对，请稍后恢复查询')
      }
    }
    if (!externalId) {
      externalId = await this.generator.findSubmission(request, clip.requestKey)
      if (!externalId) {
        await this.clips.update(
          { id: clip.id, externalId: IsNull(), status: In(UNFINISHED_STATUSES) },
          {
            status: VideoClipStatus.UNKNOWN,
            error: '未找到原提交，请在原视频生成服务核对；自动重提已阻止。',
          },
        )
        throw BusinessException.invalidState('未能确认原镜头提交，请在原视频生成服务核对后处理')
      }
      await this.clips.update(
        { id: clip.id, externalId: IsNull(), status: In(UNFINISHED_STATUSES) },
        { externalId, status: VideoClipStatus.RUNNING, error: null },
      )
    }
    const deadline = Date.now() + this.config.get('COMFYUI_GENERATION_TIMEOUT_MS', { infer: true })
    const tolerance = this.config.get('VIDEO_GEN_POLL_ERROR_TOLERANCE_MS', { infer: true })
    let consecutiveErrors = 0
    let firstErrorAt = 0
    while (Date.now() < deadline) {
      await this.assertCurrent(generation)
      try {
        const video = await this.checkOnce(clip, request, externalId, generation.id)
        if (video) return video
        consecutiveErrors = 0
      } catch (error) {
        if (!(error instanceof IntegrationError) || !error.retryable) {
          if (error instanceof IntegrationError)
            await this.recordClipError(clip.id, error.message)
          throw error
        }
        if (consecutiveErrors++ === 0) firstErrorAt = Date.now()
        this.logger.warn({
          msg: '镜头查单或下载暂时失败，稍后重试',
          generationId: generation.id,
          clipId: clip.id,
          errors: consecutiveErrors,
          reason: error.message,
        })
        if (consecutiveErrors >= 3 && Date.now() - firstErrorAt >= tolerance) {
          await this.recordClipError(clip.id, error.message)
          throw error
        }
      }
      await delay(this.config.get('COMFYUI_POLL_INTERVAL_MS', { infer: true }))
    }
    const timeout = await this.clips.update(
      { id: clip.id, externalId, status: In([VideoClipStatus.RUNNING, VideoClipStatus.UNKNOWN]) },
      { error: '等待超时，原任务可能仍在执行。按原参数恢复生成会继续查询。' },
    )
    if (!timeout.affected) {
      const completed = await this.readCompleted(clip, request, externalId, generation.id)
      if (completed) return completed
    }
    throw BusinessException.invalidState('镜头生成等待超时，可恢复查询，不会重新付费提交')
  }

  /**
   * 优先采用已落库的状态，必要时查一次厂商状态并在完成时下载入库，返回视频；仍在执行返回 null，明确失败抛错。
   * 只查询既有任务，不会产生新的提交费用。
   */
  private async checkOnce(
    clip: VideoClipEntity,
    request: VideoGenRequest,
    externalId: string,
    generationId: string,
  ): Promise<Buffer | null> {
    const saved = await this.readCompleted(clip, request, externalId, generationId)
    if (saved) return saved
    let state: VideoGenStatus
    try {
      state = await this.generator.getStatus(request, externalId)
    } catch (error) {
      // 查单期间另一执行器可能已确认完成或保存素材。
      const completed = await this.readCompleted(clip, request, externalId, generationId)
      if (completed) return completed
      throw error
    }
    const where = { id: clip.id, externalId }
    const result = await this.clips.update(
      { ...where, status: In([VideoClipStatus.RUNNING, VideoClipStatus.UNKNOWN]) },
      {
        status: state.status,
        providerTaskId: state.providerTaskId ?? clip.providerTaskId,
        error: state.error ?? null,
      },
    )
    if (!result.affected || state.status === VideoClipStatus.GENERATED) {
      return this.retrieveResult(clip, request, externalId, generationId)
    }
    if (state.status === VideoClipStatus.FAILED || state.status === VideoClipStatus.UNKNOWN) {
      throw BusinessException.invalidState(state.error ?? '镜头生成未成功')
    }
    return null
  }

  private async readCompleted(
    clip: VideoClipEntity,
    request: VideoGenRequest,
    externalId: string,
    generationId: string,
  ): Promise<Buffer | null> {
    const row = await this.clips.findOne({
      select: { status: true },
      where: { id: clip.id, externalId },
    })
    if (!row) throw BusinessException.invalidState('镜头原任务已变更，请重新预览')
    if (row.status !== VideoClipStatus.GENERATED && row.status !== VideoClipStatus.SUCCEEDED)
      return null
    return this.retrieveResult(clip, request, externalId, generationId)
  }

  private async retrieveResult(
    clip: VideoClipEntity,
    request: VideoGenRequest,
    externalId: string,
    generationId: string,
  ): Promise<Buffer | null> {
    const where = { id: clip.id, externalId }
    return this.clips.manager.transaction(async manager => {
      const repo = manager.getRepository(VideoClipEntity)
      const row = await repo.findOne({ where, lock: { mode: 'pessimistic_write' } })
      if (!row) throw BusinessException.invalidState('镜头原任务已变更，请重新预览')
      if (row.status === VideoClipStatus.SUCCEEDED && row.storageKey) {
        const video = await this.storage.get(row.storageKey)
        if (!video) throw BusinessException.invalidState('原始镜头文件已丢失，请更换素材')
        clip.storageKey = row.storageKey
        return video
      }
      if (row.status === VideoClipStatus.FAILED || row.status === VideoClipStatus.UNKNOWN)
        throw BusinessException.invalidState(row.error ?? '镜头生成未成功')
      if (row.status !== VideoClipStatus.GENERATED) return null
      const video = await this.generator.getResult(request, externalId)
      const storageKey = `video-studio/clips/${generationId}/${clip.id}.mp4`
      await this.storage.put({ key: storageKey, body: video, contentType: 'video/mp4' })
      await repo.update(where, { storageKey, status: VideoClipStatus.SUCCEEDED, error: null })
      clip.storageKey = storageKey
      return video
    })
  }

  private async recordClipError(clipId: string, error: string): Promise<void> {
    await this.clips.update({ id: clipId, status: In(UNFINISHED_STATUSES) }, { error })
  }

  /**
   * 渲染任务中断后仍停留在执行中的镜头：按原快照查一次厂商任务，完成则取回入库。
   * 不要求生成任务处于渲染中，也不推进生成任务状态；下一次预览会把它识别为可复用。
   */
  async settleOrphan(clip: VideoClipEntity): Promise<'succeeded' | 'running' | 'failed'> {
    const parsed = VideoGenRequestSchema.safeParse(clip.request)
    if (!parsed.success || !clip.externalId) return 'failed'
    try {
      const video = await this.checkOnce(clip, parsed.data, clip.externalId, clip.generationId)
      return video ? 'succeeded' : 'running'
    } catch (error) {
      if (error instanceof IntegrationError) {
        await this.recordClipError(clip.id, error.message)
        if (error.retryable) return 'running'
      }
      return 'failed'
    }
  }
}
