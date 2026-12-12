/**
 * @file 镜头素材查询与复用服务
 * @description 按画面和声音请求复用镜头，提供素材查询与剪辑来源校验。只允许同一任务内已完成、按分镜匹配的素材进入合成。
 */
import { workspaceMediaUrl } from '@common/workspace/workspace-media'
import { randomUUID } from 'crypto'
import { Inject, Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Repository } from 'typeorm'
import {
  VideoClipGuideMode,
  VideoClipSplitMode,
  VideoClipStatus,
  type VideoEdit,
  WHOLE_VIDEO_SHOT_INDEX,
  type VideoClip,
  type VideoStudioMeta,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import {
  describeVideoGenRequest,
  compatibleVideoGenRequests,
  VIDEO_GEN_PORT,
  type VideoGenPort,
  type VideoGenRequest,
} from '@integrations/video-gen/video-gen.port'
import { sha256 } from '@utils/hash.util'
import { isUniqueViolation } from '@utils/db-error.util'
import { VideoClipEntity } from '../entities/video-clip.entity'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { StoredMedia } from '../studio/media.util'
import { type ClipPlanAssets, type PlannedClip, planClipInputs } from './clip-plan'

@Injectable()
export class VideoClipService {
  constructor(
    @InjectRepository(VideoClipEntity) private readonly clips: Repository<VideoClipEntity>,
    @Inject(VIDEO_GEN_PORT) private readonly generator: VideoGenPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  get engine(): VideoStudioMeta['clipEngine'] {
    const { engine, defaults } = this.generator
    if (engine.id === 'mock') return null
    return {
      id: engine.id,
      label: engine.label,
      ...(defaults && { defaultResolution: defaults.resolution, defaultModel: defaults.model }),
    }
  }

  async validateRender(generation: VideoGenerationEntity, regenerateIds: string[]): Promise<void> {
    if (!this.engine) throw BusinessException.invalidState('尚未配置 ComfyUI 镜头生成服务')
    this.plan(generation)
    for (const id of regenerateIds) {
      const clip = await this.clips.findOne({ where: { id, generationId: generation.id } })
      if (
        !clip ||
        (clip.status !== VideoClipStatus.SUCCEEDED && clip.status !== VideoClipStatus.FAILED)
      ) {
        throw BusinessException.invalidState(
          '只能重新生成已完成或明确失败的素材；状态未知时请先核对原任务',
        )
      }
    }
  }

  async editSources(
    generation: VideoGenerationEntity,
    edit: VideoEdit,
  ): Promise<VideoClipEntity[]> {
    const single = generation.clipSplitMode === VideoClipSplitMode.SINGLE
    if (!generation.shots.length || edit.clipIds.length !== (single ? 1 : generation.shots.length))
      throw BusinessException.invalidState('请为当前时间轴的每个镜头选择一个素材')
    if (edit.captions.some(row => row.endSec > generation.durationSec))
      throw BusinessException.invalidState('字幕超出了成片时长')
    const rows = await this.clips.find({
      where: {
        generationId: generation.id,
        id: In(edit.clipIds),
        status: VideoClipStatus.SUCCEEDED,
      },
    })
    return edit.clipIds.map((id, i) => {
      const row = rows.find(item => item.id === id)
      if (!row?.storageKey || row.shotIndex !== (single ? WHOLE_VIDEO_SHOT_INDEX : i))
        throw BusinessException.invalidState('素材缺失、尚未完成或与分镜不匹配，请重新选择')
      return row
    })
  }

  async list(generationId: string): Promise<VideoClip[]> {
    const rows = await this.clips.find({
      where: { generationId },
      order: { createdAt: 'DESC' },
      take: 200,
    })
    return rows.map(clip => {
      const spec = describeVideoGenRequest(clip.request)
      return {
        id: clip.id,
        generationId,
        shotIndex: clip.shotIndex,
        status: clip.status,
        workflowVersion: clip.request.workflowVersion,
        durationSec: clip.request.durationSec,
        resolution: spec?.resolution ?? null,
        model: spec?.model ?? null,
        audio: clip.request.audio === true,
        error: clip.error,
        mediaUrl: clip.storageKey
          ? workspaceMediaUrl(`/api/v1/video-generations/${generationId}/clips/${clip.id}/media`)
          : null,
        createdAt: clip.createdAt.toISOString(),
      }
    })
  }

  async media(generationId: string, id: string): Promise<StoredMedia> {
    const clip = await this.clips.findOne({ where: { id, generationId } })
    const key = clip?.storageKey
    const stat = key ? await this.storage.stat(key) : null
    if (!key || !stat) throw BusinessException.notFound('镜头素材', id)
    return { key, contentType: 'video/mp4', size: stat.size }
  }

  /** assets：已确认的设定图与人工上传的参考图、首帧图；配图变化会得到新的生成快照与新素材 */
  async prepare(
    generation: VideoGenerationEntity,
    assets: ClipPlanAssets,
  ): Promise<VideoClipEntity[]> {
    const planned = this.plan(generation, assets)
    const result: VideoClipEntity[] = []
    const spec = {
      ...(generation.clipResolution && { resolution: generation.clipResolution }),
      ...(generation.clipModel && { model: generation.clipModel }),
    }
    for (const { shotIndex, input } of planned) {
      const request = this.generator.prepare({ ...input, ...spec })
      result.push(await this.findOrCreate(generation, shotIndex, request))
    }
    return result
  }

  private plan(generation: VideoGenerationEntity, assets?: ClipPlanAssets): PlannedClip[] {
    return planClipInputs({
      shots: generation.shots,
      videoPrompt: generation.videoPrompt ?? '',
      negativePrompt: generation.negativePrompt,
      aspectRatio: generation.aspectRatio,
      splitMode: generation.clipSplitMode ?? VideoClipSplitMode.PER_SHOT,
      guideMode: generation.clipGuideMode ?? VideoClipGuideMode.REFERENCE,
      audio: generation.clipAudio ?? false,
      assets,
    })
  }

  private async findOrCreate(
    generation: VideoGenerationEntity,
    shotIndex: number,
    request: VideoGenRequest,
  ): Promise<VideoClipEntity> {
    const inputHash = sha256(Buffer.from(JSON.stringify(request)))
    const compatibleHashes = compatibleVideoGenRequests(request).map(snapshot =>
      sha256(Buffer.from(JSON.stringify(snapshot))),
    )
    const existing = await this.clips.find({
      where: { generationId: generation.id, inputHash: In(compatibleHashes), shotIndex },
      order: { createdAt: 'DESC' },
      take: 1,
    })
    const latest = existing[0]
    if (latest && !(generation.regenerateClipIds ?? []).includes(latest.id)) return latest
    const requestKey = sha256(
      Buffer.from(
        `${generation.id}-${shotIndex}-${inputHash}-${latest ? `replace-${latest.id}` : 'initial'}`,
      ),
    )
    const known = await this.clips.findOne({ where: { requestKey } })
    if (known) return known
    const clip = this.clips.create({
      id: randomUUID(),
      generationId: generation.id,
      shotIndex,
      inputHash,
      requestKey,
      request,
      status: VideoClipStatus.PENDING,
      externalId: null,
      providerTaskId: null,
      storageKey: null,
      error: null,
    })
    try {
      await this.clips.insert(clip)
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      const winner = await this.clips.findOne({ where: { requestKey } })
      if (winner) return winner
      throw error
    }
    return clip
  }
}
