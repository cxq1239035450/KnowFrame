/**
 * @file 镜头素材查询与复用服务
 * @description 按分组范围、画面和声音请求匹配可复用的素材，已失败的素材须明确勾选重做。长片列表保证每个分段至少保留最新记录、可用成功版本与当前剪辑选中版本，局部重做保留其他分段已选的兼容版本。
 */
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { currentWorkspaceId } from '@common/workspace/workspace-context'
import { workspaceMediaUrl } from '@common/workspace/workspace-media'
import { randomUUID } from 'crypto'
import { Inject, Injectable, Optional } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Repository } from 'typeorm'
import {
  VIDEO_MAX_SHOTS,
  VideoClipPlanAction,
  VideoContinuation,
  type VideoClipPlan,
  videoClipSegments,
  VideoClipStatus,
  type VideoEdit,
  type VideoClip,
  type VideoStudioMeta,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import {
  describeVideoGenRequest,
  VIDEO_GEN_PORT,
  type VideoGenCapabilities,
  type VideoGenPort,
} from '@integrations/video-gen/video-gen.port'
import { sha256 } from '@utils/hash.util'
import { isUniqueViolation } from '@utils/db-error.util'
import { VideoClipEntity } from '../entities/video-clip.entity'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { StoredMedia } from '../studio/media.util'
import {
  type ClipSelection,
  selectClip,
  assertClipPlanReady,
  clipPlanView,
  previewImageRefs,
} from './clip-selection'
import { tailFrameKey } from '../media/tail-frame'
import { type ClipPlanAssets, planGenerationClips } from './clip-plan'

const MAX_CLIP_LIST_SCAN = 5000
const MAX_CLIP_LIST_RETURN = Math.max(200, VIDEO_MAX_SHOTS * 2)
const MIN_SUCCEEDED_PER_SLOT = 2

/** 在上限内优先保留每个分段的最新状态、最近成功版本与剪辑已选版本，防止长片前序分段被后序重做记录挤掉。 */
export function retainSlotClipRows(
  rows: readonly VideoClipEntity[],
  pinnedIds: ReadonlySet<string> = new Set(),
  limit = MAX_CLIP_LIST_RETURN,
): VideoClipEntity[] {
  if (rows.length <= limit) return [...rows]
  const kept = new Set<string>()
  const seenLatest = new Set<string>()
  const succeededPerSlot = new Map<string, number>()
  for (const row of rows) {
    const slotKey = `${row.shotIndex}:${row.request.shotEndIndex ?? ''}`
    if (pinnedIds.has(row.id)) kept.add(row.id)
    if (!seenLatest.has(slotKey)) {
      seenLatest.add(slotKey)
      kept.add(row.id)
    }
    if (row.status === VideoClipStatus.SUCCEEDED && row.storageKey) {
      const count = succeededPerSlot.get(slotKey) ?? 0
      if (count < MIN_SUCCEEDED_PER_SLOT) {
        succeededPerSlot.set(slotKey, count + 1)
        kept.add(row.id)
      }
    }
  }
  for (const row of rows) {
    if (kept.size >= limit) break
    kept.add(row.id)
  }
  return rows.filter(row => kept.has(row.id))
}

@Injectable()
export class VideoClipService {
  constructor(
    @InjectRepository(VideoClipEntity) private readonly clips: Repository<VideoClipEntity>,
    @Inject(VIDEO_GEN_PORT) private readonly generator: VideoGenPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    @Optional() private readonly config?: ConfigService<Env, true>,
    @Optional()
    @InjectRepository(VideoGenerationEntity)
    private readonly generations?: Repository<VideoGenerationEntity>,
  ) {}

  get engine(): VideoStudioMeta['clipEngine'] {
    const { engine, defaults } = this.generator
    if (!defaults) return null
    return {
      id: engine.id,
      label: engine.label,
      ...(defaults && { defaultResolution: defaults.resolution, defaultModel: defaults.model }),
    }
  }

  /** 镜头生成服务声明的单次生成上限，送审、预估与执行都按此规划 */
  get limits(): VideoGenCapabilities {
    return this.generator.capabilities
  }

  async validateRender(generation: VideoGenerationEntity, regenerateIds: string[]): Promise<void> {
    if (!this.engine) throw BusinessException.invalidState('尚未配置镜头生成服务')
    planGenerationClips(generation, undefined, this.limits)
    if (!regenerateIds.length) return
    const matches = await this.clips.count({
      where: {
        generationId: generation.id,
        id: In(regenerateIds),
        status: In([VideoClipStatus.SUCCEEDED, VideoClipStatus.FAILED]),
      },
    })
    if (matches !== regenerateIds.length) {
      throw BusinessException.invalidState(
        '每个镜头只能勾选一次，且只能重做已完成或明确失败的素材。状态未知时请先核对原任务。',
      )
    }
  }

  async retainSelectedClipIds(
    generation: VideoGenerationEntity,
    generated: readonly {
      clipId?: string
      shotIndex: number
      shotEndIndex?: number
      hasAudio?: boolean
      reused?: boolean
    }[],
    previousClipIds?: readonly string[],
  ): Promise<{ clipIds: string[]; upgradedFromSilent: boolean }> {
    const segments = videoClipSegments(generation.shots, generation.clipSplitMode)
    if (!segments.length || generated.length !== segments.length)
      throw BusinessException.invalidState('生成结果未覆盖全部分镜')
    const defaults = segments.map(({ shotIndex, shotEndIndex }, index) => {
      const clip = generated[index]
      if (!clip || clip.shotIndex !== shotIndex || clip.shotEndIndex !== shotEndIndex)
        throw BusinessException.invalidState('生成素材与当前分镜范围不符')
      if (!clip.clipId) throw BusinessException.invalidState('生成结果缺少镜头编号')
      return clip.clipId
    })
    if (!previousClipIds || previousClipIds.length !== segments.length) {
      return { clipIds: defaults, upgradedFromSilent: false }
    }
    const existingRows = await this.clips.find({
      where: {
        generationId: generation.id,
        id: In([...new Set([...previousClipIds.filter(Boolean), ...defaults])]),
      },
    })
    const rowById = new Map(existingRows.map(row => [row.id, row]))
    const previousHadAudio = previousClipIds.some(id => rowById.get(id)?.request.audio === true)
    const redo = new Set(generation.regenerateClipIds ?? [])
    const clipIds = defaults.map((fallback, i) => {
      const preferred = previousClipIds[i]
      const clip = generated[i]
      const segment = segments[i]
      if (!preferred || !clip?.reused || preferred === fallback || redo.has(preferred) || !segment)
        return fallback
      const row = rowById.get(preferred)
      if (
        row &&
        row.status === VideoClipStatus.SUCCEEDED &&
        row.storageKey &&
        row.shotIndex === segment.shotIndex &&
        row.request.shotEndIndex === segment.shotEndIndex
      ) {
        return preferred
      }
      return fallback
    })
    const nextHasAudio = clipIds.some(
      (id, i) =>
        rowById.get(id)?.request.audio === true ||
        (id === defaults[i] && Boolean(generated[i]?.hasAudio)),
    )
    return {
      clipIds,
      upgradedFromSilent:
        Boolean(previousClipIds.filter(Boolean).length) && !previousHadAudio && nextHasAudio,
    }
  }

  async editSources(
    generation: VideoGenerationEntity,
    edit: VideoEdit,
  ): Promise<VideoClipEntity[]> {
    const segments = videoClipSegments(generation.shots, generation.clipSplitMode)
    if (!segments.length || edit.clipIds.length !== segments.length)
      throw BusinessException.invalidState('请为当前时间轴的每个片段选择一个素材')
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
      const segment = segments[i]
      if (
        !row?.storageKey ||
        !segment ||
        row.shotIndex !== segment.shotIndex ||
        row.request.shotEndIndex !== segment.shotEndIndex
      )
        throw BusinessException.invalidState('素材缺失、尚未完成或与分镜不匹配，请重新选择')
      return row
    })
  }

  async list(generationId: string): Promise<VideoClip[]> {
    const [found, generation] = await Promise.all([
      this.clips.find({
        where: { generationId },
        order: { createdAt: 'DESC', id: 'DESC' },
        take: MAX_CLIP_LIST_SCAN,
      }),
      this.generations?.findOne({ where: { id: generationId } }),
    ])
    const rows = retainSlotClipRows(found, new Set(generation?.edit?.clipIds ?? []))
    return rows.map(clip => {
      const spec = describeVideoGenRequest(clip.request)
      return {
        id: clip.id,
        generationId,
        shotIndex: clip.shotIndex,
        ...(clip.request.shotEndIndex !== undefined && { shotEndIndex: clip.request.shotEndIndex }),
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
        ...(clip.request.previousClipId && { previousClipId: clip.request.previousClipId }),
        ...(clip.updatedAt && { updatedAt: clip.updatedAt.toISOString() }),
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

  private budget(): Pick<VideoClipPlan, 'maxNewSeconds'> {
    const workspace = currentWorkspaceId()
    const maxNewSeconds =
      (workspace
        ? this.config?.get('VIDEO_WORKSPACE_MAX_NEW_SECONDS', { infer: true })?.[workspace]
        : undefined) ?? this.config?.get('VIDEO_CLIP_MAX_NEW_SECONDS', { infer: true })
    return maxNewSeconds === undefined ? {} : { maxNewSeconds }
  }

  /** 仅预估当前快照，不读写文件，也不登记镜头任务。 */
  async preview(generation: VideoGenerationEntity, assets: ClipPlanAssets): Promise<VideoClipPlan> {
    return { ...clipPlanView(await this.select(generation, assets, true)), ...this.budget() }
  }

  async prepare(
    generation: VideoGenerationEntity,
    assets: ClipPlanAssets,
    approvedNewShotIndices?: number[],
  ): Promise<VideoClipEntity[]> {
    const selections = await this.select(generation, assets, false)
    const failed = selections.find(row => row.action === VideoClipPlanAction.FAILED)
    assertClipPlanReady(
      { ...clipPlanView(selections), ...this.budget() },
      approvedNewShotIndices,
      failed?.latest?.error,
    )
    const result: VideoClipEntity[] = []
    for (const { shotIndex, request, latest, action, newId } of selections) {
      if (latest && action !== VideoClipPlanAction.REDO) result.push(latest)
      else {
        const row = await this.findOrCreate(generation, shotIndex, request, latest, newId)
        if (row.id !== newId && selections.some(item => item.request.previousClipId === newId))
          throw BusinessException.invalidState('前段版本发生变化，请重新预览生成计划')
        result.push(row)
      }
    }
    return result
  }

  private async select(
    generation: VideoGenerationEntity,
    assets: ClipPlanAssets,
    preview: boolean,
  ): Promise<ClipSelection[]> {
    const candidates = await this.clips.find({
      where: { generationId: generation.id },
      order: { createdAt: 'DESC', id: 'DESC' },
    })
    const planned = planGenerationClips(
      generation,
      preview ? previewImageRefs(generation.id, assets, candidates) : assets,
      this.limits,
    )
    const spec = {
      ...(generation.clipResolution && { resolution: generation.clipResolution }),
      ...(generation.clipModel && { model: generation.clipModel }),
    }
    const selections: ClipSelection[] = []
    let previous: string | undefined
    let previousMs = 0
    for (const { shotIndex, shotEndIndex, input, continuation } of planned) {
      if (continuation && previous) {
        // 预览与建单按上游版本寻址。提交前才有真实字节，届时再计算文件摘要。
        const key = tailFrameKey(generation.id, previous, previousMs)
        const frame = { key, sha256: sha256(Buffer.from(key)), extension: 'png' as const }
        if (continuation === VideoContinuation.TAIL) input.firstFrame = frame
        else input.references = [...(input.references ?? []), frame]
      }
      const request = {
        ...this.generator.prepare({ ...input, ...spec }),
        ...(shotEndIndex !== undefined && { shotEndIndex }),
      }
      const linked = continuation ? { ...request, previousClipId: previous } : request
      const selection = selectClip(
        shotIndex,
        linked,
        candidates,
        generation.regenerateClipIds ?? [],
      )
      if (!selection.latest || selection.action === VideoClipPlanAction.REDO)
        selection.newId = randomUUID()
      previous = selection.newId ?? selection.latest?.id
      previousMs = Math.round(
        ((generation.shots[shotEndIndex ?? shotIndex]?.endSec ?? 0) -
          (generation.shots[shotIndex]?.startSec ?? 0)) *
          1000,
      )
      selections.push(selection)
    }
    return selections
  }

  private async findOrCreate(
    generation: VideoGenerationEntity,
    shotIndex: number,
    request: VideoClipEntity['request'],
    latest: VideoClipEntity | undefined,
    newId?: string,
  ): Promise<VideoClipEntity> {
    const inputHash = sha256(Buffer.from(JSON.stringify(request)))
    const requestKey = sha256(
      Buffer.from(
        `${generation.id}-${shotIndex}-${inputHash}-${latest ? `replace-${latest.id}` : 'initial'}`,
      ),
    )
    const known = await this.clips.findOne({ where: { requestKey } })
    if (known) return known
    const clip = this.clips.create({
      id: newId ?? randomUUID(),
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
