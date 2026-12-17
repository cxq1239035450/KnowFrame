/**
 * @file Agent 接口记录装饰器
 * @description 统一拦截 mock 与 Mastra 的每次业务调用，保留原适配器的 this、返回值和异常，轮询在适配器内部完成。
 */
import { AgentOperation } from '@knowframe/shared'
import type { AgentTraceService } from '@common/agent-trace/agent-trace.service'
import { AgentCapability, type AgentPort } from './agent.port'

export function traceAgent(source: AgentPort, trace: AgentTraceService): AgentPort {
  const wrap =
    <I extends { idempotencyKey: string }, R>(
      operation: AgentOperation,
      capability: AgentCapability,
      method: (input: I) => Promise<R>,
    ) =>
    (input: I): Promise<R> =>
      trace.run(
        {
          operation,
          provider: source.engine.id,
          engine: source.engineOf(capability).id,
          input,
        },
        () => method.call(source, input),
      )
  return {
    engine: source.engine,
    engineOf: capability => source.engineOf(capability),
    draftVideoScript: wrap(
      AgentOperation.DRAFT_VIDEO_SCRIPT,
      AgentCapability.VIDEO_SCRIPT,
      source.draftVideoScript,
    ),
    authorVideoComposition: wrap(
      AgentOperation.AUTHOR_VIDEO_COMPOSITION,
      AgentCapability.VIDEO_COMPOSITION,
      source.authorVideoComposition,
    ),
    collectIntel: wrap(
      AgentOperation.COLLECT_INTEL,
      AgentCapability.INTEL_COLLECT,
      source.collectIntel,
    ),
    analyzeVideo: wrap(
      AgentOperation.ANALYZE_VIDEO,
      AgentCapability.VIDEO_ANALYSIS,
      source.analyzeVideo,
    ),
    assessKnowledgeCandidate: wrap(
      AgentOperation.ASSESS_KNOWLEDGE_CANDIDATE,
      AgentCapability.KNOWLEDGE_ASSESS,
      source.assessKnowledgeCandidate,
    ),
    collectSocialVideos: wrap(
      AgentOperation.COLLECT_SOCIAL_VIDEOS,
      AgentCapability.INTEL_SOCIAL,
      source.collectSocialVideos,
    ),
    inferAudiencePersona: wrap(
      AgentOperation.INFER_AUDIENCE_PERSONA,
      AgentCapability.AUDIENCE_PERSONA,
      source.inferAudiencePersona,
    ),
    summarizeSocialTrends: wrap(
      AgentOperation.SUMMARIZE_SOCIAL_TRENDS,
      AgentCapability.INTEL_SOCIAL_SUMMARY,
      source.summarizeSocialTrends,
    ),
    answerAssistant: wrap(
      AgentOperation.ANSWER_ASSISTANT,
      AgentCapability.ASSISTANT_CHAT,
      source.answerAssistant,
    ),
    profileEnterprise: wrap(
      AgentOperation.PROFILE_ENTERPRISE,
      AgentCapability.ENTERPRISE_PROFILE,
      source.profileEnterprise,
    ),
    summarizeReviewLessons: wrap(
      AgentOperation.SUMMARIZE_REVIEW_LESSONS,
      AgentCapability.REVIEW_LESSONS,
      source.summarizeReviewLessons,
    ),
    generateProductViews: wrap(
      AgentOperation.GENERATE_PRODUCT_VIEWS,
      AgentCapability.PRODUCT_VIEWS,
      source.generateProductViews,
    ),
    generateCharacterSheet: wrap(
      AgentOperation.GENERATE_CHARACTER_SHEET,
      AgentCapability.PRODUCT_VIEWS,
      source.generateCharacterSheet,
    ),
    proposeMaterialNeeds: wrap(
      AgentOperation.PROPOSE_MATERIAL_NEEDS,
      AgentCapability.VIDEO_SCRIPT,
      source.proposeMaterialNeeds,
    ),
    generateMaterialImage: wrap(
      AgentOperation.GENERATE_MATERIAL_IMAGE,
      AgentCapability.PRODUCT_VIEWS,
      source.generateMaterialImage,
    ),
  }
}
