/**
 * @file 创作助手草稿查询服务
 * @description 供首页对话工具在视频生成任务的创作助手会话中只读查询本任务：精简草稿、图片清单（别名、名称、来源、已缓存的逐图描述与使用的镜头）、生成前审核、素材需求、三视图状态与镜头生成预估，以及提示词所需的任务要点、草稿摘要、图片清单与审核摘要；并把图片别名解析回本任务的参考图；把助手的修改项登记为草稿修改提案（按当前草稿预演，只返回提案，草稿由用户在页面应用时保存）。图片一律以别名（R{seq}、M{seq}、F、V）出现，不返回图片 id、存储位置或图片地址（提案中解析后的配图资源只保存在工具调用记录上供页面应用，不回传模型）；只读取已缓存的图片描述，不调用视觉 Agent，不写入任何数据。
 */
import { HttpStatus, Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Repository } from 'typeorm'
import {
  type DraftPatchOp,
  ErrorCode,
  parseVideoImageAlias,
  type VideoDraftProposal,
  VIDEO_PRODUCT_VIEW_ALIAS,
  type VideoGeneration,
  VideoImageAliasKind,
  VideoReferenceOrigin,
  VideoReferenceRole,
  videoImageAlias,
} from '@knowframe/shared'
import { ReviewImageKind } from '@enums/video-review.enum'
import { BusinessException } from '@exceptions/business.exception'
import { VideoImageObservationEntity } from '../entities/video-image-observation.entity'
import { VideoReferenceImageEntity } from '../entities/video-reference-image.entity'
import { MaterialNeedService } from '../materials/material-need.service'
import { ReferenceImageService } from '../references/reference-image.service'
import { ProductViewService } from '../views/product-view.service'
import {
  type AssistantClipPlan,
  type AssistantImageLine,
  type AssistantReview,
  type AssistantShot,
  briefLines,
  draftSummaryLines,
  imageAliasMap,
  imageLines,
  pickShots,
  REFERENCE_ROLE_LABELS,
  reviewLines,
  shotsByAlias,
  summarizeClipPlan,
  toAssistantReview,
} from './draft-assistant'
import { buildDraftProposal } from './draft-proposal'
import { generatedImageEvidence, REVIEW_IMAGE_PROMPT_VERSION } from './review-image-evidence'
import { draftSnapshotOf } from './video-draft'
import { VideoGenerationQueryService } from './video-generation-query.service'
import { VideoProductionService } from './video-production.service'
import { VideoStudioPipelineService } from './video-studio-pipeline.service'

const ORIGIN_LABELS: Record<VideoReferenceOrigin, string> = {
  [VideoReferenceOrigin.UPLOAD]: '上传',
  [VideoReferenceOrigin.ASSET]: '素材库',
  [VideoReferenceOrigin.AI_GENERATED]: '素材拓展 AI 生成',
}

const DESCRIPTION_MAX_CHARS = 500

export interface VideoDraftAssistantContext {
  brief: string[]
  draftRevision: number
  running: boolean
  /** 是否为外贸任务，外贸任务需要遵守事实红线 */
  trade: boolean
  outputLanguage: string
  shots: string[]
  images: string[]
  review: string[]
}

export interface AssistantDraft {
  draftRevision: number
  title: string | null
  script: string | null
  videoPrompt: string | null
  negativePrompt: string | null
  settings: Pick<
    VideoGeneration,
    | 'clipSplitMode'
    | 'clipGuideMode'
    | 'clipAudio'
    | 'captionsEnabled'
    | 'clipResolution'
    | 'clipModel'
  >
  totalShots: number
  shots: AssistantShot[]
  /** 不存在的镜头编号 */
  missingShots?: number[]
  /** 没有指定镜头且镜头数超过单次上限时的提示 */
  note?: string
}

export interface AssistantImage {
  alias: string
  name: string | null
  role: string
  source: string
  /** 视觉 Agent 在生成前审核时给出的描述（未审核过的图片没有），或 AI 生成图的需求说明 */
  description?: string
  /** 从素材库添加时的来源与真实性标注 */
  note?: string
  /** 使用这张图的镜头编号 */
  usedInShots?: number[]
}

export type ResolvedImageAlias =
  | { ok: true; alias: string; imageId: string; name: string | null }
  | { ok: false; alias: string; reason: string }

@Injectable()
export class VideoDraftAssistantService {
  constructor(
    @InjectRepository(VideoReferenceImageEntity)
    private readonly imageRepository: Repository<VideoReferenceImageEntity>,
    @InjectRepository(VideoImageObservationEntity)
    private readonly observationRepository: Repository<VideoImageObservationEntity>,
    private readonly query: VideoGenerationQueryService,
    private readonly pipeline: VideoStudioPipelineService,
    private readonly referenceImages: ReferenceImageService,
    private readonly materialNeeds: MaterialNeedService,
    private readonly productViews: ProductViewService,
    private readonly production: VideoProductionService,
  ) {}

  async context(id: string): Promise<VideoDraftAssistantContext> {
    const [generation, rows, views] = await Promise.all([
      this.query.get(id),
      this.rowsOf(id),
      this.productViews.getSet(id),
    ])
    const aliases = imageAliasMap(rows)
    const images: AssistantImageLine[] = rows.map(row => ({
      alias: videoImageAlias(row),
      name: row.name,
      source: `${REFERENCE_ROLE_LABELS[row.role]}，${ORIGIN_LABELS[row.origin ?? VideoReferenceOrigin.UPLOAD]}`,
    }))
    if (views.confirmed && !views.skipped)
      images.push({ alias: VIDEO_PRODUCT_VIEW_ALIAS, name: null, source: '已确认的三视图设定图' })
    return {
      brief: briefLines(generation),
      draftRevision: generation.draftRevision ?? 0,
      running: generation.running,
      trade: Boolean(generation.trade),
      outputLanguage: generation.outputLanguage,
      shots: draftSummaryLines(generation.shots, aliases),
      images: imageLines(images),
      review: reviewLines(toAssistantReview(generation)),
    }
  }

  /** 任务标题，任务不存在时抛出 404；还没有标题时取原始文案开头 */
  async titleOf(id: string): Promise<string> {
    const generation = await this.pipeline.findOrFail(id)
    return generation.title?.trim() || generation.inputText?.trim() || '视频创作助手'
  }

  async getDraft(
    id: string,
    limit: number,
    shotNumbers?: readonly number[],
  ): Promise<AssistantDraft> {
    const [generation, rows] = await Promise.all([this.query.get(id), this.rowsOf(id)])
    const { shots, missing } = pickShots(generation.shots, imageAliasMap(rows), limit, shotNumbers)
    return {
      draftRevision: generation.draftRevision ?? 0,
      title: generation.title,
      script: generation.script,
      videoPrompt: generation.videoPrompt,
      negativePrompt: generation.negativePrompt,
      settings: {
        clipSplitMode: generation.clipSplitMode,
        clipGuideMode: generation.clipGuideMode,
        clipAudio: generation.clipAudio,
        captionsEnabled: generation.captionsEnabled,
        clipResolution: generation.clipResolution ?? null,
        clipModel: generation.clipModel ?? null,
      },
      totalShots: generation.shots.length,
      shots,
      ...(missing.length && { missingShots: missing }),
      ...(!shotNumbers &&
        generation.shots.length > limit && {
          note: `共 ${generation.shots.length} 镜，只返回前 ${limit} 镜，其余镜头请用 shotNumbers 指定`,
        }),
    }
  }

  async listImages(id: string, aliases?: readonly string[]): Promise<AssistantImage[]> {
    const [generation, rows, views, notes] = await Promise.all([
      this.query.get(id),
      this.rowsOf(id),
      this.productViews.getSet(id),
      this.referenceImages.loadNotes(id),
    ])
    const aliasById = imageAliasMap(rows)
    const usage = shotsByAlias(generation.shots, aliasById)
    const sheet =
      views.confirmed && !views.skipped
        ? await this.productViews.confirmedSheet(await this.pipeline.findOrFail(id))
        : undefined
    const descriptions = await this.cachedDescriptions([
      ...rows.map(row => ({ kind: this.reviewKindOf(row.role), sha256: row.sha256 })),
      ...(sheet ? [{ kind: ReviewImageKind.SHEET, sha256: sheet.sha256 }] : []),
    ])

    const images: AssistantImage[] = rows.map(row => {
      const alias = videoImageAlias(row)
      const note = notes.get(row.id)
      const description = note?.generated
        ? generatedImageEvidence(note.generated)
        : descriptions.get(`${this.reviewKindOf(row.role)}:${row.sha256}`)
      const used = usage.get(alias)
      return {
        alias,
        name: row.name,
        role: REFERENCE_ROLE_LABELS[row.role],
        source: ORIGIN_LABELS[row.origin ?? VideoReferenceOrigin.UPLOAD],
        ...(description && { description: description.slice(0, DESCRIPTION_MAX_CHARS) }),
        ...(row.origin === VideoReferenceOrigin.ASSET && note?.origin && { note: note.origin }),
        ...(used && { usedInShots: used }),
      }
    })
    if (sheet) {
      const description = descriptions.get(`${ReviewImageKind.SHEET}:${sheet.sha256}`)
      images.push({
        alias: VIDEO_PRODUCT_VIEW_ALIAS,
        name: null,
        role: '三视图设定图',
        source: '已确认',
        ...(description && { description: description.slice(0, DESCRIPTION_MAX_CHARS) }),
      })
    }
    if (!aliases) return images
    const wanted = new Set(aliases)
    return images.filter(image => wanted.has(image.alias))
  }

  async getProductionReview(id: string): Promise<AssistantReview> {
    return toAssistantReview(await this.query.get(id))
  }

  async listMaterialNeeds(id: string): Promise<{
    proposing: boolean
    proposalError: string | null
    items: Array<Record<string, unknown>>
  }> {
    const [set, rows] = await Promise.all([this.materialNeeds.getSet(id), this.rowsOf(id)])
    const aliases = imageAliasMap(rows)
    return {
      proposing: set.proposing,
      proposalError: set.proposalError,
      items: set.items.map(item => ({
        name: item.name,
        purpose: item.purpose,
        prompt: item.prompt,
        status: item.status,
        shots: item.shotIndexes.map(index => index + 1),
        ...(item.imageId && { image: aliases.get(item.imageId) ?? '（参考图已删除）' }),
        ...(item.error && { error: item.error }),
        ...(item.note && { note: item.note }),
        versions: item.versions.map(version => ({
          version: version.version,
          status: version.status,
          adopted: version.adopted,
          ...(version.instruction && { instruction: version.instruction }),
        })),
      })),
    }
  }

  async getProductViews(id: string): Promise<Record<string, unknown>> {
    const set = await this.productViews.getSet(id)
    const current = set.current
    return {
      confirmed: set.confirmed,
      skipped: set.skipped ?? false,
      running: set.running,
      confirmedAt: set.confirmedAt,
      alias: set.confirmed && !set.skipped ? VIDEO_PRODUCT_VIEW_ALIAS : null,
      versions: set.history.length,
      current: current
        ? {
            status: current.status,
            source: current.source,
            note: current.note,
            error: current.error,
            version: set.history.length - set.history.findIndex(item => item.id === current.id),
          }
        : null,
    }
  }

  /** 按已保存的草稿预估；未完成当前版本的生成前审核等情况由生成服务抛出可读原因 */
  async previewClipPlan(id: string): Promise<AssistantClipPlan> {
    return summarizeClipPlan(await this.production.previewClips(id, {}))
  }

  /**
   * 把创作助手的修改项登记为提案：补全 id、原值与配图资源，按当前草稿预演；
   * 任务执行中、还没有脚本或有不能应用的项时抛出可读原因（回传给模型修正），不写入草稿
   */
  async proposeDraftPatch(
    id: string,
    input: { rationale: string; ops: readonly DraftPatchOp[] },
  ): Promise<VideoDraftProposal> {
    const [generation, entity, rows] = await Promise.all([
      this.query.get(id),
      this.pipeline.findOrFail(id),
      this.rowsOf(id),
    ])
    if (generation.running)
      throw BusinessException.invalidState('任务正在执行，暂不能修改草稿，请等执行结束后再提出修改')
    if (!entity.script || !entity.videoPrompt || !entity.shots.length)
      throw BusinessException.invalidState('任务还没有脚本和分镜，不能修改草稿')
    const result = buildDraftProposal({
      snapshot: draftSnapshotOf(entity),
      baseRevision: entity.draftRevision,
      durationSec: entity.durationSec,
      rows,
      rationale: input.rationale,
      ops: input.ops,
    })
    if (!result.ok)
      throw new BusinessException(
        ErrorCode.VALIDATION_FAILED,
        `提案不能应用，请修正后重新提出：\n${result.errors.join('\n')}`,
        HttpStatus.BAD_REQUEST,
      )
    return result.proposal
  }

  /** 把别名解析为本任务的普通参考图；首帧图与三视图不能作为分镜配图 */
  async resolveImageAlias(id: string, alias: string): Promise<ResolvedImageAlias> {
    const parsed = parseVideoImageAlias(alias)
    if (!parsed) return { ok: false, alias, reason: `图片别名 ${alias} 格式不对` }
    if (parsed.kind === VideoImageAliasKind.FIRST_FRAME)
      return { ok: false, alias, reason: '首帧图只用于第一段，不能作为分镜配图' }
    if (parsed.kind === VideoImageAliasKind.PRODUCT_VIEW)
      return { ok: false, alias, reason: '三视图设定图会自动附带，不能作为分镜配图' }
    const row = await this.imageRepository.findOne({
      where: { generationId: id, seq: parsed.seq, role: VideoReferenceRole.REFERENCE },
    })
    const normalized = row ? videoImageAlias(row) : null
    if (!row || normalized !== alias.replace(/^@/, '').trim().toUpperCase())
      return { ok: false, alias, reason: `本任务没有图片 ${alias}，可能已删除` }
    return { ok: true, alias: normalized, imageId: row.id, name: row.name }
  }

  private reviewKindOf(role: VideoReferenceRole): ReviewImageKind {
    return role === VideoReferenceRole.FIRST_FRAME
      ? ReviewImageKind.FIRST_FRAME
      : ReviewImageKind.REFERENCE
  }

  private async cachedDescriptions(
    keys: ReadonlyArray<{ kind: ReviewImageKind; sha256: string }>,
  ): Promise<Map<string, string>> {
    if (!keys.length) return new Map()
    const rows = await this.observationRepository.find({
      where: {
        promptVersion: REVIEW_IMAGE_PROMPT_VERSION,
        sha256: In([...new Set(keys.map(key => key.sha256))]),
      },
    })
    return new Map(rows.map(row => [`${row.kind}:${row.sha256}`, row.observation]))
  }

  private rowsOf(id: string): Promise<VideoReferenceImageEntity[]> {
    return this.imageRepository.find({
      where: { generationId: id },
      order: { createdAt: 'ASC', id: 'ASC' },
    })
  }
}
