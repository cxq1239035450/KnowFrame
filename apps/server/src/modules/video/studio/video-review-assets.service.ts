/**
 * @file 视频生成前的素材核验服务
 * @description 按用途读取原图、已确认设定图及本轮参考图片，交给视觉 Agent 逐图核验。逐图描述与素材对照按图片内容 sha256 与提示词版本缓存在当前工作空间，重新审核时未变化的图片不再送 Agent，只把变化的图片连同产品原图、设定图一起送去刷新描述与对照；图片全部未变化时不调用 Agent。素材拓展 AI 生成的参考图不送视觉分析，改用需求名称、用途与提示词写成文字说明，并注明不能作为实拍依据。参考图附上用户起的名称，审核意见可与页面名称对应；从素材库添加的参考图附上素材名称与真实性标注。单次视觉分析按 VIDEO_REVIEW_VISUAL_TIMEOUT_MS 限时，超时或可重试的失败自动重试一次。只将文字证据交给审核 Bot，不传存储位置、签名链接或图片字节。
 */
import { randomUUID } from 'crypto'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Repository } from 'typeorm'
import { z } from 'zod'
import {
  VIDEO_MAX_IMAGE_BYTES,
  VIDEO_MAX_REFERENCE_IMAGES,
  VIDEO_SEGMENT_REFERENCES,
} from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { ReviewImageKind } from '@enums/video-review.enum'
import {
  AGENT_PORT,
  AgentCapability,
  type AgentPort,
  type AnalyzeVideoInput,
  type StructuredOutputResult,
} from '@integrations/agent/agent.port'
import { IntegrationError } from '@integrations/integration.error'
import type { ImageAsset } from '@integrations/integration.types'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { sha256 } from '@utils/hash.util'
import { readImageSize, sniffImage } from '@utils/image.util'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoImageObservationEntity } from '../entities/video-image-observation.entity'
import type {
  ReferenceImageNote,
  RenderReferenceImages,
} from '../references/reference-image.service'
import { ProductViewService } from '../views/product-view.service'
import {
  assertSafeObservation,
  comparisonDigest,
  evidenceSchema,
  generatedImageEvidence,
  REVIEW_IMAGE_PROMPT_VERSION,
  reviewImagePrompt,
} from './review-image-evidence'

// 自动生成的三视图允许达到 Mastra 接入层的 20 MB 上限，上传图片沿用工作室限制。
const MAX_SHEET_BYTES = 20 * 1024 * 1024

type ImageKind = Exclude<ReviewImageKind, typeof ReviewImageKind.COMPARISON>

interface ReviewImage {
  label: string
  key: string
  kind: ImageKind
  sha256?: string
  limit?: number
}

interface LoadedImage extends ReviewImage {
  frame: ImageAsset
  hash: string
  /** 缓存键：同一内容在不同用途下的提示词不同，分别描述 */
  cacheKey: string
}

/** 证据按页面顺序排列：送视觉分析的图片对应 image，AI 生成的参考图只有文字说明 */
type EvidenceEntry = { label: string; image: ReviewImage } | { label: string; text: string }

interface VisualStats {
  calls: number
  retries: number
}

const ANCHOR_KINDS: ReadonlySet<ImageKind> = new Set([
  ReviewImageKind.PRODUCT,
  ReviewImageKind.SHEET,
])

const cacheKeyOf = (kind: string, hash: string): string => `${kind}:${hash}`

function formatImageNote(base: string, note?: ReferenceImageNote): string {
  const parts = [
    ...(note?.name ? [`用户命名“${note.name}”`] : []),
    ...(note?.origin ? [note.origin] : []),
  ]
  return base + (parts.length ? `（${parts.join('；')}）` : '')
}

/** 名称来自用户输入，加引号标明只是称呼；素材来源与真实性由用户在素材库标注 */
export function referenceLabel(index: number, note?: ReferenceImageNote): string {
  return formatImageNote(`参考图 ${index + 1}`, note)
}

export function firstFrameLabel(note?: ReferenceImageNote): string {
  return formatImageNote('首帧图', note)
}

function isRetryable(error: unknown): boolean {
  return !(error instanceof IntegrationError) || error.retryable
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size))
  return chunks
}

@Injectable()
export class VideoReviewAssetsService {
  private readonly logger = new Logger(VideoReviewAssetsService.name)

  constructor(
    private readonly productViews: ProductViewService,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    private readonly config: ConfigService<Env, true>,
    @InjectRepository(VideoImageObservationEntity)
    private readonly observationRepository: Repository<VideoImageObservationEntity>,
  ) {}

  async describe(
    generation: VideoGenerationEntity,
    assets: RenderReferenceImages,
    jobId: string,
    notes: ReadonlyMap<string, ReferenceImageNote> = new Map(),
  ): Promise<string> {
    if (assets.references.length > VIDEO_MAX_REFERENCE_IMAGES)
      throw new IntegrationError('storage', '参考图超过数量上限，请减少后重新审核', false)
    const startedAt = Date.now()
    const entries = await this.collectEntries(generation, assets, notes)
    if (entries.length === 0) {
      return '本次未提供产品原图、三视图设定图、首帧图或参考图，生成将仅依据文本提示词，无法从图片核验外观或实拍真实性。'
    }

    const loaded = new Map<ReviewImage, LoadedImage>()
    for (const entry of entries) {
      if ('image' in entry) loaded.set(entry.image, await this.readImage(entry.image))
    }
    const images = [...loaded.values()]
    if (this.agent.engineOf(AgentCapability.VIDEO_ANALYSIS).id === 'mock') {
      return [
        `模拟模式，仅检查文件可读性，未分析画面内容。可读取的素材：${images.map(image => image.label).join('、') || '无'}。不得据此推断外观或真实性。`,
        ...entries.flatMap(entry => ('text' in entry ? [`- ${entry.label}：${entry.text}`] : [])),
      ].join('\n')
    }

    const observations = new Map<string, string>()
    let comparison: string | null = null
    const stats: VisualStats = { calls: 0, retries: 0 }
    let cachedCount = 0
    let describedCount = 0
    if (images.length) {
      const digest = comparisonDigest(images)
      const cached = await this.observationRepository.find({
        where: {
          promptVersion: REVIEW_IMAGE_PROMPT_VERSION,
          sha256: In([...new Set([...images.map(image => image.hash), digest])]),
        },
      })
      for (const row of cached) {
        if (row.kind === ReviewImageKind.COMPARISON) {
          if (row.sha256 === digest) comparison = row.observation
        } else observations.set(cacheKeyOf(row.kind, row.sha256), row.observation)
      }
      const pending = [
        ...new Map(
          images.filter(image => !observations.has(image.cacheKey)).map(i => [i.cacheKey, i]),
        ).values(),
      ]
      cachedCount = images.filter(image => observations.has(image.cacheKey)).length
      describedCount = pending.length
      if (pending.length || comparison === null) {
        comparison = await this.refresh(images, pending, observations, digest, jobId, {
          generationId: generation.id,
          stats,
        })
      }
    }

    this.logger.log({
      msg: '生成前审核素材核验完成',
      generationId: generation.id,
      images: images.length,
      cached: cachedCount,
      described: describedCount,
      generatedNotes: entries.length - images.length,
      agentCalls: stats.calls,
      retries: stats.retries,
      durationMs: Date.now() - startedAt,
    })
    return [
      ...entries.map(entry =>
        'text' in entry
          ? `- ${entry.label}：${entry.text}`
          : `- ${entry.label}：${observations.get(loaded.get(entry.image)!.cacheKey) ?? ''}`,
      ),
      comparison === null
        ? '- 素材对照：本次没有可供视觉核验的产品图或实拍图，AI 生成的图片只能作构图参考。'
        : `- 素材对照：${comparison}`,
    ].join('\n')
  }

  private async collectEntries(
    generation: VideoGenerationEntity,
    assets: RenderReferenceImages,
    notes: ReadonlyMap<string, ReferenceImageNote>,
  ): Promise<EvidenceEntry[]> {
    const sheet = await this.productViews.confirmedSheet(generation)
    const entries: EvidenceEntry[] = []
    const add = (image: ReviewImage, note?: ReferenceImageNote): void => {
      entries.push(
        note?.generated
          ? { label: image.label, text: generatedImageEvidence(note.generated) }
          : { label: image.label, image },
      )
    }
    if (generation.imageKey)
      add({ label: '产品原图', key: generation.imageKey, kind: ReviewImageKind.PRODUCT })
    if (sheet)
      add({
        label: '已确认三视图设定图',
        ...sheet,
        kind: ReviewImageKind.SHEET,
        limit: MAX_SHEET_BYTES,
      })
    if (assets.firstFrame) {
      const note = notes.get(assets.firstFrameId ?? '')
      add(
        { label: firstFrameLabel(note), ...assets.firstFrame, kind: ReviewImageKind.FIRST_FRAME },
        note,
      )
    }
    assets.references.forEach((ref, index) => {
      const note = notes.get(assets.referenceIds?.[index] ?? '')
      add({ label: referenceLabel(index, note), ...ref, kind: ReviewImageKind.REFERENCE }, note)
    })
    return entries
  }

  /**
   * 只描述缓存中没有的图片。产品原图与设定图每批都附上，供对照外观；其余未变化的图片只以已有描述参与对照。
   * 没有需要描述的图片（例如删除了一张参考图）时，仍附上产品原图与设定图重新对照，没有它们时附上第一张图片。
   */
  private async refresh(
    images: LoadedImage[],
    pending: LoadedImage[],
    observations: Map<string, string>,
    digest: string,
    jobId: string,
    context: { generationId: string; stats: VisualStats },
  ): Promise<string> {
    const anchors = [
      ...new Map(images.filter(i => ANCHOR_KINDS.has(i.kind)).map(i => [i.cacheKey, i])).values(),
    ]
    const pendingAnchors = pending.filter(image => ANCHOR_KINDS.has(image.kind))
    const batches = chunk(
      pending.filter(image => !ANCHOR_KINDS.has(image.kind)),
      VIDEO_SEGMENT_REFERENCES,
    )
    if (!batches.length) batches.push([])
    const keys = images.map(image => image.key)
    const comparisons: string[] = []
    let engine = ''
    for (const [index, batch] of batches.entries()) {
      const targets = index === 0 ? [...pendingAnchors, ...batch] : batch
      const targetKeys = new Set(targets.map(image => image.cacheKey))
      const attached = anchors.filter(image => !targetKeys.has(image.cacheKey))
      if (!targets.length && !attached.length) attached.push(images[0]!)
      const attachedKeys = new Set(attached.map(image => image.cacheKey))
      const known = images.flatMap(image => {
        const text = observations.get(image.cacheKey)
        return text && !targetKeys.has(image.cacheKey) && !attachedKeys.has(image.cacheKey)
          ? [{ label: image.label, text }]
          : []
      })
      const schema = evidenceSchema(targets.length)
      const result = await this.analyze(
        {
          idempotencyKey: `${jobId}-visual${index ? `-${index}` : ''}`,
          prompt: reviewImagePrompt({
            targets: targets.map(image => image.label),
            context: attached.map(image => image.label),
            known,
          }),
          outputSchema: z.toJSONSchema(schema),
          frames: [...targets, ...attached].map(image => image.frame),
        },
        context,
      )
      const parsed = schema.safeParse(result.output)
      if (!parsed.success)
        throw new IntegrationError('agent', '素材分析结果不完整，请重新审核', true)
      assertSafeObservation([...parsed.data.observations, parsed.data.comparison].join('\n'), keys)
      const fresh = targets.map((image, i) => ({ image, text: parsed.data.observations[i]! }))
      for (const { image, text } of fresh) observations.set(image.cacheKey, text)
      // 每批成功后立即缓存，后续批次失败时下次审核只需补齐剩下的图片。
      await this.store(
        fresh.map(({ image, text }) => ({ kind: image.kind, sha256: image.hash, text })),
        result.engine,
      )
      comparisons.push(parsed.data.comparison)
      engine = result.engine
    }
    const comparison = comparisons.join('\n')
    await this.store(
      [{ kind: ReviewImageKind.COMPARISON, sha256: digest, text: comparison }],
      engine,
    )
    return comparison
  }

  private async analyze(
    input: Omit<AnalyzeVideoInput, 'timeoutMs'>,
    { generationId, stats }: { generationId: string; stats: VisualStats },
  ): Promise<StructuredOutputResult> {
    const timeoutMs = this.config.get('VIDEO_REVIEW_VISUAL_TIMEOUT_MS', { infer: true })
    const failed = (error: unknown): IntegrationError =>
      new IntegrationError('agent', '素材画面分析失败，请稍后重新审核', isRetryable(error))
    stats.calls += 1
    try {
      return await this.agent.analyzeVideo({ ...input, timeoutMs })
    } catch (error) {
      if (!isRetryable(error)) throw failed(error)
      // 外部错误信息可能带有请求参数，日志只记录是否重试。
      this.logger.warn({ msg: '素材画面分析失败，自动重试一次', generationId, timeoutMs })
    }
    stats.calls += 1
    stats.retries += 1
    try {
      return await this.agent.analyzeVideo({
        ...input,
        idempotencyKey: `${input.idempotencyKey}-retry1`,
        timeoutMs,
      })
    } catch (error) {
      throw failed(error)
    }
  }

  private async store(
    rows: { kind: ReviewImageKind; sha256: string; text: string }[],
    engine: string,
  ): Promise<void> {
    if (!rows.length) return
    await this.observationRepository
      .createQueryBuilder()
      .insert()
      .into(VideoImageObservationEntity)
      .values(
        rows.map(row => ({
          id: randomUUID(),
          kind: row.kind,
          sha256: row.sha256,
          promptVersion: REVIEW_IMAGE_PROMPT_VERSION,
          observation: row.text,
          engine: engine.slice(0, 64),
        })),
      )
      // 并发审核写入同一张图片的描述时保留先写入的一条
      .orIgnore()
      .execute()
  }

  private async readImage(image: ReviewImage): Promise<LoadedImage> {
    const { key, label, limit = VIDEO_MAX_IMAGE_BYTES } = image
    const unavailable = (error: unknown): never => {
      throw new IntegrationError(
        'storage',
        `${label}读取失败，请稍后重新审核`,
        !(error instanceof IntegrationError) || error.retryable,
      )
    }
    const stat = await this.storage.stat(key).catch(unavailable)
    if (!stat || !stat.size || stat.size > limit)
      throw new IntegrationError('storage', `${label}缺失或过大，请替换后重新审核`, false)
    const bytes = await this.storage.get(key).catch(unavailable)
    const hash = bytes && sha256(bytes)
    if (!bytes || !hash || bytes.length !== stat.size || (image.sha256 && hash !== image.sha256))
      throw new IntegrationError('storage', `${label}已变化，请刷新后重新审核`, false)
    const type = sniffImage(bytes)
    if (!type || !readImageSize(bytes))
      throw new IntegrationError('storage', `${label}格式无效，请上传可读取的图片`, false)
    return {
      ...image,
      frame: { bytes, extension: type.extension },
      hash,
      cacheKey: cacheKeyOf(image.kind, hash),
    }
  }
}
