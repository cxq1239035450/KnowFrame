/**
 * @file 视频工作室任务执行服务
 * @description 执行 video-studio 队列中的两步：脚本（先从知识库取已审批的行业版位画像、爆款规律总结，并分类型检索资料与视频分析，Agent 读文案/参考图片/资料写脚本、分段、提示词、发布文案、推荐 Hashtag 与创作依据，写回后提交 bot 校验；任何一项知识库读取失败都只是少一份参考）与渲染（渲染器生成 mp4 → 写入存储 → 登记成片）。只处理状态与 attempt 都与任务数据一致的生成任务，过期任务直接跳过；每次状态回写都带前置状态与 attempt 条件。失败时把生成任务标记为 failed 并记录阶段与原因，再把错误抛给队列。
 */
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import {
  KnowledgeEntryKind,
  type KnowledgeSearchHit,
  socialPlacementsForPublish,
  VideoGenerationStatus,
  VideoRenderSource,
} from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import type { ImageAsset } from '@integrations/integration.types'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import {
  type PlacementPersonaHit,
  type PlacementPersonaQuery,
  KnowledgeSearchService,
  type TrendSummaryHit,
} from '@modules/knowledge/search/knowledge-search.service'
import { isUniqueViolation } from '@utils/db-error.util'
import { sha256 } from '@utils/hash.util'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoRenderEntity } from '../entities/video-render.entity'
import { VIDEO_RENDERER, type VideoRenderer } from '../media/video-renderer'
import { sniffImage } from './media.util'
import { availableCreativeRefs, buildKnowledgeQuery } from './script-knowledge'
import { normalizeScriptDraft, UNTITLED_VIDEO } from './script-normalize'
import {
  buildRenderPlatformBrief,
  buildScriptPrompt,
  requireOutputLanguage,
  SCRIPT_JSON_SCHEMA,
} from './script-prompt'
import {
  STEP_FAILED_STAGE,
  STEP_RUNNING_STATUS,
  STUDIO_STEP,
  type StudioJobResult,
  type StudioRenderJobData,
  type StudioScriptJobData,
  type StudioStep,
  toErrorMessage,
} from './video-studio.jobs'
import { VideoScriptReviewService } from './video-script-review.service'

const TOPIC_MAX_LENGTH = 40
const IMAGE_TOPIC = '图片生成'

/** 资料与视频分析分开检索，避免一类结果挤掉另一类；画像与爆款规律单独按投放目标挑选，不参与相似度检索 */
const SOURCE_KINDS = [KnowledgeEntryKind.SOURCE, KnowledgeEntryKind.WORK]
const ANALYSIS_KINDS = [KnowledgeEntryKind.ANALYSIS]

interface ScriptReferences {
  persona: PlacementPersonaHit | null
  trend: TrendSummaryHit | null
  knowledge: KnowledgeSearchHit[]
}

@Injectable()
export class VideoStudioJobService {
  private readonly logger = new Logger(VideoStudioJobService.name)
  private readonly scriptTimeoutMs: number
  private readonly knowledgeTopK: number

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @InjectRepository(VideoRenderEntity)
    private readonly renderRepository: Repository<VideoRenderEntity>,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    @Inject(VIDEO_RENDERER) private readonly renderer: VideoRenderer,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    config: ConfigService<Env, true>,
    private readonly knowledgeSearch: KnowledgeSearchService,
    private readonly scriptReview: VideoScriptReviewService,
  ) {
    this.scriptTimeoutMs = config.get('VIDEO_SCRIPT_TIMEOUT_MS', { infer: true })
    this.knowledgeTopK = config.get('VIDEO_SCRIPT_KNOWLEDGE_TOP_K', { infer: true })
  }

  async runScript(data: StudioScriptJobData, jobId: string): Promise<StudioJobResult> {
    const generation = await this.loadCurrent(STUDIO_STEP.SCRIPT, data.generationId, data.attempt)
    if (!generation) return { generationId: data.generationId, skipped: true }

    try {
      const image = await this.loadImage(generation)
      const { persona, trend, knowledge } = await this.gatherReferences(
        generation,
        data.revisionNote,
      )
      const prompt = buildScriptPrompt({
        inputText: generation.inputText,
        hasImage: Boolean(image),
        durationSec: generation.durationSec,
        aspectRatio: generation.aspectRatio,
        placement: generation.placement,
        market: generation.market,
        outputLanguage: generation.outputLanguage,
        revisionNote: data.revisionNote,
        previousScript: generation.script ?? undefined,
        knowledge,
        persona,
        trend,
      })
      const result = await this.agent.draftVideoScript({
        idempotencyKey: jobId,
        prompt,
        outputSchema: SCRIPT_JSON_SCHEMA,
        image,
        timeoutMs: this.scriptTimeoutMs,
      })
      const draft = normalizeScriptDraft(result.draft, generation.durationSec, {
        availableRefs: availableCreativeRefs({
          hasPersona: Boolean(persona),
          hasTrend: Boolean(trend),
          knowledgeCount: knowledge.length,
        }),
      })
      // 新脚本让上一次成片失效；旧成片仍保留在成片列表中供评分
      const update = await this.generationRepository.update(
        { id: generation.id, status: VideoGenerationStatus.SCRIPTING, attempt: data.attempt },
        {
          status: VideoGenerationStatus.SCRIPTED,
          ...draft,
          scriptEngine: result.engine,
          citations: knowledge.map(hit => hit.citation),
          personaCitation: persona?.citation ?? null,
          trendCitation: trend?.citation ?? null,
          renderId: null,
          error: null,
          failedStage: null,
        },
      )
      this.logger.log({
        msg: '脚本生成完成',
        generationId: generation.id,
        attempt: data.attempt,
        engine: result.engine,
        durationMs: result.durationMs,
        citations: knowledge.length,
        persona: persona?.entryId ?? null,
        trend: trend?.entryId ?? null,
        applied: Boolean(update.affected),
      })
      if (update.affected) await this.scriptReview.submitQuietly(generation.id)
      return { generationId: generation.id, skipped: false }
    } catch (error) {
      await this.markFailed(STUDIO_STEP.SCRIPT, generation.id, data.attempt, error)
      throw error
    }
  }

  async runRender(data: StudioRenderJobData, jobId: string): Promise<StudioJobResult> {
    const generation = await this.loadCurrent(STUDIO_STEP.RENDER, data.generationId, data.attempt)
    if (!generation) return { generationId: data.generationId, skipped: true }

    try {
      if (!generation.script || !generation.videoPrompt)
        throw new Error('生成任务缺少脚本或视频提示词')
      const language = requireOutputLanguage(generation.outputLanguage)
      const title = generation.title ?? UNTITLED_VIDEO
      const clip = await this.renderer.render({
        jobKey: jobId,
        title,
        durationSec: generation.durationSec,
        aspectRatio: generation.aspectRatio,
        shots: generation.shots,
        videoPrompt: generation.videoPrompt,
        negativePrompt: generation.negativePrompt ?? undefined,
        image: await this.loadImage(generation),
        platform: buildRenderPlatformBrief(generation.placement),
        language: { id: language.id, label: language.label },
      })
      const render = await this.registerRender(generation, data.attempt, title, clip)
      const update = await this.generationRepository.update(
        { id: generation.id, status: VideoGenerationStatus.RENDERING, attempt: data.attempt },
        {
          status: VideoGenerationStatus.RENDERED,
          renderId: render.id,
          renderEngine: clip.engine,
          error: null,
          failedStage: null,
        },
      )
      this.logger.log({
        msg: '视频渲染完成',
        generationId: generation.id,
        attempt: data.attempt,
        renderId: render.id,
        engine: clip.engine,
        durationMs: clip.durationMs,
        applied: Boolean(update.affected),
      })
      return { generationId: generation.id, skipped: false, renderId: render.id }
    } catch (error) {
      await this.markFailed(STUDIO_STEP.RENDER, generation.id, data.attempt, error)
      throw error
    }
  }

  private async gatherReferences(
    generation: VideoGenerationEntity,
    revisionNote: string | undefined,
  ): Promise<ScriptReferences> {
    const query: PlacementPersonaQuery = {
      placements: socialPlacementsForPublish(generation.placement),
      market: generation.market,
      language: generation.outputLanguage,
      topicId: generation.topicId,
    }
    const [persona, trend, knowledge] = await Promise.all([
      this.readQuietly(generation.id, '行业版位画像', null, () =>
        this.knowledgeSearch.findPlacementPersona(query),
      ),
      this.readQuietly(generation.id, '爆款规律总结', null, () =>
        this.knowledgeSearch.findTrendSummary(query),
      ),
      this.searchKnowledge(generation, revisionNote),
    ])
    return { persona, trend, knowledge }
  }

  private async searchKnowledge(
    generation: VideoGenerationEntity,
    revisionNote: string | undefined,
  ): Promise<KnowledgeSearchHit[]> {
    if (this.knowledgeTopK <= 0) return []
    const query = buildKnowledgeQuery({
      inputText: generation.inputText,
      revisionNote,
      placement: generation.placement,
      market: generation.market,
    })
    if (!query) return []
    const [sources, analyses] = await Promise.all([
      this.readQuietly(generation.id, '知识库资料', [], () =>
        this.knowledgeSearch.search({ query, topK: this.knowledgeTopK, kinds: SOURCE_KINDS }),
      ),
      this.readQuietly(generation.id, '视频分析', [], () =>
        this.knowledgeSearch.search({
          query,
          topK: Math.ceil(this.knowledgeTopK / 2),
          kinds: ANALYSIS_KINDS,
        }),
      ),
    ])
    const seen = new Set<string>()
    return [...sources, ...analyses].filter(hit => {
      if (seen.has(hit.entryId)) return false
      seen.add(hit.entryId)
      return true
    })
  }

  /** 知识库不可用时照常写脚本：这些内容只是参考，不应让整个脚本步骤失败 */
  private async readQuietly<T>(
    generationId: string,
    label: string,
    fallback: T,
    read: () => Promise<T>,
  ): Promise<T> {
    try {
      return await read()
    } catch (error) {
      this.logger.warn({
        msg: `读取${label}失败，脚本将不参考这部分内容`,
        generationId,
        reason: toErrorMessage(error),
      })
      return fallback
    }
  }

  /** 生成任务已被重新提交（attempt 变化）或已离开执行中状态时，返回 undefined 表示任务过期 */
  private async loadCurrent(
    step: StudioStep,
    generationId: string,
    attempt: number,
  ): Promise<VideoGenerationEntity | undefined> {
    const generation = await this.generationRepository.findOne({ where: { id: generationId } })
    if (generation?.status === STEP_RUNNING_STATUS[step] && generation.attempt === attempt) {
      return generation
    }
    this.logger.warn({
      msg: '跳过过期的视频工作室任务',
      generationId,
      step,
      attempt,
      currentAttempt: generation?.attempt,
      currentStatus: generation?.status,
    })
    return undefined
  }

  private async loadImage(generation: VideoGenerationEntity): Promise<ImageAsset | undefined> {
    if (!generation.imageKey) return undefined
    const bytes = await this.storage.get(generation.imageKey)
    if (!bytes) throw new Error(`参考图片不存在：${generation.imageKey}`)
    const sniffed = sniffImage(bytes)
    if (!sniffed) throw new Error('参考图片格式无法识别')
    return { bytes, extension: sniffed.extension }
  }

  /** 相同内容的成片只登记一次：已存在时复用，并发插入撞上唯一约束时读取已存在的行 */
  private async registerRender(
    generation: VideoGenerationEntity,
    attempt: number,
    title: string,
    clip: { video: Buffer; contentType: string; width: number; height: number; engine: string },
  ): Promise<VideoRenderEntity> {
    const digest = sha256(clip.video)
    const existing = await this.renderRepository.findOne({ where: { sha256: digest } })
    if (existing) return existing

    const storageKey = `video-studio/renders/${generation.id}/attempt-${attempt}.mp4`
    await this.storage.put({ key: storageKey, body: clip.video, contentType: clip.contentType })
    const render = this.renderRepository.create({
      source: VideoRenderSource.GENERATED,
      generationId: generation.id,
      title,
      topic: generation.inputText
        ? generation.inputText.replace(/\s+/g, ' ').trim().slice(0, TOPIC_MAX_LENGTH)
        : IMAGE_TOPIC,
      storageKey,
      contentType: clip.contentType,
      bytes: clip.video.length,
      sha256: digest,
      width: clip.width,
      height: clip.height,
      renderEngine: clip.engine,
    })
    try {
      return await this.renderRepository.save(render)
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      const raced = await this.renderRepository.findOne({ where: { sha256: digest } })
      if (!raced) throw error
      return raced
    }
  }

  private async markFailed(
    step: StudioStep,
    generationId: string,
    attempt: number,
    error: unknown,
  ): Promise<void> {
    const message = toErrorMessage(error)
    this.logger.error({ msg: '视频工作室任务失败', generationId, step, attempt, reason: message })
    try {
      await this.generationRepository.update(
        { id: generationId, status: STEP_RUNNING_STATUS[step], attempt },
        {
          status: VideoGenerationStatus.FAILED,
          failedStage: STEP_FAILED_STAGE[step],
          error: message,
        },
      )
    } catch (bookkeeping) {
      // 原始错误对排查更有用，记录状态失败只写日志
      this.logger.error({
        msg: '记录视频工作室任务失败状态时出错',
        generationId,
        reason: toErrorMessage(bookkeeping),
      })
    }
  }
}
