/**
 * @file 视频脚本参考资料服务
 * @description 为脚本步骤读取行业版位画像、爆款规律、知识库资料（资料与视频分析分开检索后去重，最多取提示词预算允许的条数）、按提示词预算挑选的已审批审核经验和企业画像；只读不写，任一来源读取失败都降级为空并记日志，不让脚本步骤失败。只在 worker 中提供。
 */
import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import {
  type EnterpriseProfileContent,
  KnowledgeEntryKind,
  type KnowledgeSearchHit,
  socialPlacementsForPublish,
  VIDEO_REVIEW_LESSON_PROMPT_MAX,
  type VideoReviewLessonRef,
} from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { EnterpriseProfileQueryService } from '@modules/enterprise/profiles/enterprise-profile-query.service'
import {
  type PlacementPersonaHit,
  type PlacementPersonaQuery,
  KnowledgeSearchService,
  type TrendSummaryHit,
} from '@modules/knowledge/search/knowledge-search.service'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import { buildKnowledgeQuery, selectReviewLessons } from './script-knowledge'
import { SCRIPT_PROMPT_BUDGET } from './script-prompt-budget'
import { toErrorMessage } from './video-studio.jobs'

/** 资料与视频分析分开检索，避免一类结果挤掉另一类；画像与爆款规律单独按投放目标挑选，不参与相似度检索 */
const SOURCE_KINDS = [KnowledgeEntryKind.SOURCE, KnowledgeEntryKind.WORK]
const ANALYSIS_KINDS = [KnowledgeEntryKind.ANALYSIS]

export interface ScriptReferences {
  persona: PlacementPersonaHit | null
  trend: TrendSummaryHit | null
  knowledge: KnowledgeSearchHit[]
  /** 已按预算挑选的审核经验，顺序即提示词中的 [L1]… */
  reviewLessons: VideoReviewLessonRef[]
}

@Injectable()
export class VideoScriptReferencesService {
  private readonly logger = new Logger(VideoScriptReferencesService.name)
  private readonly knowledgeTopK: number

  constructor(
    config: ConfigService<Env, true>,
    private readonly knowledgeSearch: KnowledgeSearchService,
    private readonly enterpriseProfiles: EnterpriseProfileQueryService,
  ) {
    this.knowledgeTopK = config.get('VIDEO_SCRIPT_KNOWLEDGE_TOP_K', { infer: true })
  }

  /** 画像不可用时可继续写脚本，但不能替换为另一家企业的画像 */
  async resolveEnterpriseProfile(
    generation: VideoGenerationEntity,
  ): Promise<EnterpriseProfileContent | null> {
    if (!generation.tradeOptions && !generation.enterpriseProfileId) return null
    return this.readQuietly(generation.id, '企业画像', null, () =>
      this.enterpriseProfiles.resolveContentOrNull(generation.enterpriseProfileId ?? null),
    )
  }

  async gather(
    generation: VideoGenerationEntity,
    revisionNote: string | undefined,
  ): Promise<ScriptReferences> {
    const query: PlacementPersonaQuery = {
      placements: socialPlacementsForPublish(generation.placement),
      market: generation.market,
      language: generation.outputLanguage,
      topicId: generation.topicId,
      profileId: generation.enterpriseProfileId ?? null,
    }
    const [persona, trend, knowledge, lessons] = await Promise.all([
      this.readQuietly(generation.id, '行业版位画像', null, () =>
        this.knowledgeSearch.findPlacementPersona(query),
      ),
      this.readQuietly(generation.id, '爆款规律总结', null, () =>
        this.knowledgeSearch.findTrendSummary(query),
      ),
      this.searchKnowledge(generation, revisionNote),
      this.readQuietly(generation.id, '审核经验', [], () =>
        this.knowledgeSearch.findReviewLessons({
          profileId: query.profileId,
          limit: VIDEO_REVIEW_LESSON_PROMPT_MAX,
        }),
      ),
    ])
    const reviewLessons = selectReviewLessons(lessons, SCRIPT_PROMPT_BUDGET.reviewLessons)
    return { persona, trend, knowledge, reviewLessons }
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
    const profileId = generation.enterpriseProfileId
    const [sources, analyses] = await Promise.all([
      this.readQuietly(generation.id, '知识库资料', [], () =>
        this.knowledgeSearch.search({
          query,
          topK: this.knowledgeTopK,
          kinds: SOURCE_KINDS,
          ...(profileId && { profileId }),
        }),
      ),
      this.readQuietly(generation.id, '视频分析', [], () =>
        this.knowledgeSearch.search({
          query,
          topK: Math.ceil(this.knowledgeTopK / 2),
          kinds: ANALYSIS_KINDS,
          ...(profileId && { profileId }),
        }),
      ),
    ])
    const seen = new Set<string>()
    return [...sources, ...analyses]
      .filter(hit => {
        if (seen.has(hit.entryId)) return false
        seen.add(hit.entryId)
        return true
      })
      .slice(0, SCRIPT_PROMPT_BUDGET.knowledgeHits)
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
}
