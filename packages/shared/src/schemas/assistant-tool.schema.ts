/**
 * @file 首页对话工具参数 schema
 * @description 定义 Agent 可调用的 34 个对话工具（其中 6 个视频草稿只读工具与草稿修改提案工具只在视频生成任务的创作助手会话中提供，任务由会话决定、参数不带任务 id，图片用别名指代；提案工具的入参定义在 video-draft-patch.schema；查看创建选项、整理脚本要点与提出创意方向 3 个工具只在新建脚本会话中提供，入参定义在 video-brief.schema）的入参结构（只用可转换为 JSON Schema 的基础类型，供大模型 Function Calling 使用），以及工具名到入参 schema 的映射。后端先用这里的 schema 校验模型给出的参数，再按各业务接口自己的请求 schema 二次校验后调用对应服务。
 */
import { z } from 'zod'
import {
  ASSISTANT_DRAFT_TOOL_MAX_SHOTS,
  ASSISTANT_TOOL_MAX_PAGE_SIZE,
} from '../constants/home.constants'
import {
  INTEL_MAX_HASHTAG_LENGTH,
  INTEL_MAX_KEYWORD_LENGTH,
  INTEL_MAX_KEYWORDS,
  INTEL_TOPIC_MAX_HASHTAGS,
  INTEL_TOPIC_MAX_KEYWORDS,
  INTEL_TOPIC_MAX_NAME_LENGTH,
} from '../constants/intel.constants'
import { KNOWLEDGE_CANDIDATE_MAX_NOTE } from '../constants/knowledge.constants'
import {
  VIDEO_DURATION_MAX_SEC,
  VIDEO_DURATION_MIN_SEC,
  VIDEO_MAX_HASHTAGS,
  VIDEO_MAX_INPUT_TEXT,
  VIDEO_MAX_PUBLISH_COPY,
  VIDEO_MAX_REFERENCE_IMAGES,
  VIDEO_MAX_REVISION_NOTE,
  VIDEO_MAX_SHOTS,
} from '../constants/video-studio.constants'
import { AssistantToolName, IntelRetryTarget } from '../enums/assistant.enum'
import {
  IntelSourceType,
  SocialPlacement,
  SocialPlatform,
  SocialVideoSort,
} from '../enums/intel.enum'
import {
  KnowledgeCandidateDecision,
  KnowledgeCandidateSource,
  KnowledgeCandidateStatus,
  KnowledgeEntryKind,
} from '../enums/knowledge.enum'
import { VideoPublicationSort, VideoPublicationStatus } from '../enums/video-publication.enum'
import {
  OutputLanguage,
  PublishMarket,
  PublishPlacement,
  PublishPlatform,
  VideoAspectRatio,
} from '../enums/video-studio.enum'
import { VideoImageAliasSchema } from '../video-image-alias'
import {
  GetVideoBriefOptionsToolArgsSchema,
  ProposeCreativeDirectionsToolArgsSchema,
  ProposeVideoBriefToolArgsSchema,
} from './video-brief.schema'
import { ProposeVideoDraftPatchToolArgsSchema } from './video-draft-patch.schema'

const pageField = () => z.number().int().min(1).default(1).describe('页码，从 1 开始')
const pageSizeField = () =>
  z.number().int().min(1).max(ASSISTANT_TOOL_MAX_PAGE_SIZE).default(10).describe('每页条数')
const idField = (description: string) => z.uuid().describe(description)
const keywordsField = (max: number) =>
  z.array(z.string().trim().min(1).max(INTEL_MAX_KEYWORD_LENGTH)).max(max)
const hashtagsField = (max: number) =>
  z
    .array(z.string().trim().min(1).max(INTEL_MAX_HASHTAG_LENGTH))
    .max(max)
    .describe('Hashtag，可带或不带 #')

export const ListIntelTopicsToolArgsSchema = z.object({
  enabled: z.boolean().optional().describe('只看启用或停用的配置，不传返回全部'),
  page: pageField(),
  pageSize: pageSizeField(),
})

export const ListIntelItemsToolArgsSchema = z.object({
  collectionId: idField('只看某个采集批次').optional(),
  topicId: idField('只看某个行业采集配置').optional(),
  sourceType: z.enum(IntelSourceType).optional(),
  market: z.enum(PublishMarket).optional(),
  language: z.enum(OutputLanguage).optional(),
  page: pageField(),
  pageSize: pageSizeField(),
})

export const ListSocialVideosToolArgsSchema = z.object({
  placement: z.enum(SocialPlacement).optional().describe('版位，如 youtube-shorts'),
  platform: z.enum(SocialPlatform).optional(),
  topicId: idField('只看某个行业采集配置').optional(),
  tag: z.string().trim().min(1).max(50).optional().describe('内容标签或原帖 Hashtag'),
  market: z.enum(PublishMarket).optional(),
  language: z.enum(OutputLanguage).optional(),
  collectionId: idField('只看某个采集批次').optional(),
  since: z.iso.datetime().optional().describe('只看该时间（ISO 8601）之后发布的内容'),
  sort: z.enum(SocialVideoSort).default(SocialVideoSort.RECENT).describe('views 按播放量倒序'),
  page: pageField(),
  pageSize: pageSizeField(),
})

export const GetSocialVideoToolArgsSchema = z.object({ id: idField('爆款内容 id') })

export const ListAudiencePersonasToolArgsSchema = z.object({
  topicId: idField('行业采集配置 id').optional(),
  placement: z.enum(SocialPlacement).optional(),
  market: z.enum(PublishMarket).optional(),
  language: z.enum(OutputLanguage).optional(),
  pageSize: pageSizeField(),
})

export const GetIntelCollectionToolArgsSchema = z.object({ id: idField('采集批次 id') })

export const UpsertIntelTopicToolArgsSchema = z.object({
  id: idField('要修改的配置 id；不传表示新建').optional(),
  name: z.string().trim().min(1).max(INTEL_TOPIC_MAX_NAME_LENGTH).optional(),
  keywords: keywordsField(INTEL_TOPIC_MAX_KEYWORDS).optional(),
  hashtags: hashtagsField(INTEL_TOPIC_MAX_HASHTAGS).optional(),
  placements: z.array(z.enum(SocialPlacement)).min(1).optional(),
  market: z.enum(PublishMarket).optional(),
  language: z.enum(OutputLanguage).nullable().optional(),
  enabled: z.boolean().optional(),
})

export const StartNewsCollectionToolArgsSchema = z.object({
  keywords: keywordsField(INTEL_MAX_KEYWORDS).min(1),
  topicId: idField('关联的行业采集配置').optional(),
  market: z.enum(PublishMarket).optional(),
  language: z.enum(OutputLanguage).nullable().optional(),
})

export const StartSocialCollectionToolArgsSchema = z.object({
  topicId: idField('关联的行业采集配置').optional(),
  keywords: keywordsField(INTEL_MAX_KEYWORDS).optional(),
  hashtags: hashtagsField(INTEL_TOPIC_MAX_HASHTAGS).optional(),
  placements: z.array(z.enum(SocialPlacement)).min(1).optional().describe('不传时采集全部版位'),
  market: z.enum(PublishMarket).optional(),
  language: z.enum(OutputLanguage).nullable().optional(),
})

export const RetryIntelTaskToolArgsSchema = z.object({
  collectionId: idField('采集批次 id'),
  target: z.enum(IntelRetryTarget).describe('review 重跑 bot 校验，summary 重新生成爆款规律总结'),
})

export const RegeneratePersonaToolArgsSchema = z.object({
  placement: z.enum(SocialPlacement),
  topicId: idField('行业采集配置 id').optional(),
  market: z.enum(PublishMarket).optional(),
  language: z.enum(OutputLanguage).nullable().optional(),
})

export const SearchKnowledgeToolArgsSchema = z.object({
  query: z.string().trim().min(1).max(1000),
  topK: z.number().int().min(1).max(10).default(5),
  kinds: z.array(z.enum(KnowledgeEntryKind)).min(1).optional(),
})

export const ListKnowledgeCandidatesToolArgsSchema = z.object({
  status: z.enum(KnowledgeCandidateStatus).optional(),
  source: z.enum(KnowledgeCandidateSource).optional(),
  page: pageField(),
  pageSize: pageSizeField(),
})

export const GetKnowledgeCandidateToolArgsSchema = z.object({ id: idField('入库候选 id') })

export const RetryCandidateAssessToolArgsSchema = z.object({ id: idField('入库候选 id') })

export const DecideKnowledgeCandidateToolArgsSchema = z.object({
  id: idField('入库候选 id'),
  decision: z.enum(KnowledgeCandidateDecision),
  note: z.string().trim().max(KNOWLEDGE_CANDIDATE_MAX_NOTE).optional().describe('审批说明'),
})

export const ListVideoGenerationsToolArgsSchema = z.object({
  page: pageField(),
  pageSize: pageSizeField(),
})

export const GetVideoGenerationToolArgsSchema = z.object({ id: idField('视频生成任务 id') })

export const GetPublicationStatsToolArgsSchema = z.object({
  platform: z.enum(PublishPlatform).optional(),
  placement: z.enum(PublishPlacement).optional(),
  status: z.enum(VideoPublicationStatus).optional(),
  renderId: idField('成片 id').optional(),
  sort: z.enum(VideoPublicationSort).default(VideoPublicationSort.RECENT),
  pageSize: pageSizeField(),
})

export const CreateVideoScriptToolArgsSchema = z.object({
  inputText: z
    .string()
    .trim()
    .min(1)
    .max(VIDEO_MAX_INPUT_TEXT)
    .describe('选题、核心卖点与参考要点'),
  durationSec: z.number().int().min(VIDEO_DURATION_MIN_SEC).max(VIDEO_DURATION_MAX_SEC).optional(),
  aspectRatio: z.enum(VideoAspectRatio).optional(),
  placement: z.enum(PublishPlacement).optional(),
  market: z.enum(PublishMarket).optional(),
  outputLanguage: z.enum(OutputLanguage).optional(),
  topicId: idField('关联的行业采集配置').optional(),
})

export const ReviseVideoScriptToolArgsSchema = z.object({
  id: idField('视频生成任务 id'),
  revisionNote: z.string().trim().min(1).max(VIDEO_MAX_REVISION_NOTE).describe('修改意见'),
})

export const UpdatePublishCopyToolArgsSchema = z
  .object({
    id: idField('视频生成任务 id'),
    publishCopy: z.string().trim().max(VIDEO_MAX_PUBLISH_COPY).optional(),
    hashtags: hashtagsField(VIDEO_MAX_HASHTAGS).optional(),
  })
  .refine(value => value.publishCopy !== undefined || value.hashtags !== undefined, {
    message: '至少修改发布文案或 Hashtag 中的一项',
  })

export const RenderVideoGenerationToolArgsSchema = z.object({
  id: idField('视频生成任务 id（按当前脚本渲染）'),
})

export const PublishVideoRenderToolArgsSchema = z.object({
  renderId: idField('成片 id'),
  placements: z.array(z.enum(PublishPlacement)).min(1).describe('投放位置'),
  caption: z.string().trim().max(VIDEO_MAX_PUBLISH_COPY).optional(),
  hashtags: hashtagsField(VIDEO_MAX_HASHTAGS).optional(),
})

/*
 * 以下 6 个工具只在视频生成任务的创作助手会话中提供，任务由会话作用范围决定，参数里没有任务 id。
 */

export const GetVideoDraftToolArgsSchema = z.object({
  shotNumbers: z
    .array(z.int().min(1).max(VIDEO_MAX_SHOTS))
    .min(1)
    .max(ASSISTANT_DRAFT_TOOL_MAX_SHOTS)
    .optional()
    .describe(
      `只看这些镜头，编号从 1 开始，一次最多 ${ASSISTANT_DRAFT_TOOL_MAX_SHOTS} 个；不传时返回前 ${ASSISTANT_DRAFT_TOOL_MAX_SHOTS} 镜`,
    ),
})

export const ListVideoImagesToolArgsSchema = z.object({
  aliases: z
    .array(VideoImageAliasSchema)
    .min(1)
    .max(VIDEO_MAX_REFERENCE_IMAGES + 2)
    .optional()
    .describe('只看这些图片，如 R1、M2、F、V；不传返回全部图片'),
})

export const GetProductionReviewToolArgsSchema = z.object({})

export const ListMaterialNeedsToolArgsSchema = z.object({})

export const GetProductViewsToolArgsSchema = z.object({})

export const PreviewClipPlanToolArgsSchema = z.object({})

/** 工具名 → 入参 schema */
export const ASSISTANT_TOOL_ARGS_SCHEMAS = {
  [AssistantToolName.LIST_INTEL_TOPICS]: ListIntelTopicsToolArgsSchema,
  [AssistantToolName.LIST_INTEL_ITEMS]: ListIntelItemsToolArgsSchema,
  [AssistantToolName.LIST_SOCIAL_VIDEOS]: ListSocialVideosToolArgsSchema,
  [AssistantToolName.GET_SOCIAL_VIDEO]: GetSocialVideoToolArgsSchema,
  [AssistantToolName.LIST_AUDIENCE_PERSONAS]: ListAudiencePersonasToolArgsSchema,
  [AssistantToolName.GET_INTEL_COLLECTION]: GetIntelCollectionToolArgsSchema,
  [AssistantToolName.UPSERT_INTEL_TOPIC]: UpsertIntelTopicToolArgsSchema,
  [AssistantToolName.START_NEWS_COLLECTION]: StartNewsCollectionToolArgsSchema,
  [AssistantToolName.START_SOCIAL_COLLECTION]: StartSocialCollectionToolArgsSchema,
  [AssistantToolName.RETRY_INTEL_TASK]: RetryIntelTaskToolArgsSchema,
  [AssistantToolName.REGENERATE_PERSONA]: RegeneratePersonaToolArgsSchema,
  [AssistantToolName.SEARCH_KNOWLEDGE]: SearchKnowledgeToolArgsSchema,
  [AssistantToolName.LIST_KNOWLEDGE_CANDIDATES]: ListKnowledgeCandidatesToolArgsSchema,
  [AssistantToolName.GET_KNOWLEDGE_CANDIDATE]: GetKnowledgeCandidateToolArgsSchema,
  [AssistantToolName.RETRY_CANDIDATE_ASSESS]: RetryCandidateAssessToolArgsSchema,
  [AssistantToolName.DECIDE_KNOWLEDGE_CANDIDATE]: DecideKnowledgeCandidateToolArgsSchema,
  [AssistantToolName.LIST_VIDEO_GENERATIONS]: ListVideoGenerationsToolArgsSchema,
  [AssistantToolName.GET_VIDEO_GENERATION]: GetVideoGenerationToolArgsSchema,
  [AssistantToolName.GET_PUBLICATION_STATS]: GetPublicationStatsToolArgsSchema,
  [AssistantToolName.CREATE_VIDEO_SCRIPT]: CreateVideoScriptToolArgsSchema,
  [AssistantToolName.REVISE_VIDEO_SCRIPT]: ReviseVideoScriptToolArgsSchema,
  [AssistantToolName.UPDATE_PUBLISH_COPY]: UpdatePublishCopyToolArgsSchema,
  [AssistantToolName.RENDER_VIDEO_GENERATION]: RenderVideoGenerationToolArgsSchema,
  [AssistantToolName.PUBLISH_VIDEO_RENDER]: PublishVideoRenderToolArgsSchema,
  [AssistantToolName.GET_VIDEO_DRAFT]: GetVideoDraftToolArgsSchema,
  [AssistantToolName.LIST_VIDEO_IMAGES]: ListVideoImagesToolArgsSchema,
  [AssistantToolName.GET_PRODUCTION_REVIEW]: GetProductionReviewToolArgsSchema,
  [AssistantToolName.LIST_MATERIAL_NEEDS]: ListMaterialNeedsToolArgsSchema,
  [AssistantToolName.GET_PRODUCT_VIEWS]: GetProductViewsToolArgsSchema,
  [AssistantToolName.PREVIEW_CLIP_PLAN]: PreviewClipPlanToolArgsSchema,
  [AssistantToolName.PROPOSE_VIDEO_DRAFT_PATCH]: ProposeVideoDraftPatchToolArgsSchema,
  [AssistantToolName.GET_VIDEO_BRIEF_OPTIONS]: GetVideoBriefOptionsToolArgsSchema,
  [AssistantToolName.PROPOSE_VIDEO_BRIEF]: ProposeVideoBriefToolArgsSchema,
  [AssistantToolName.PROPOSE_CREATIVE_DIRECTIONS]: ProposeCreativeDirectionsToolArgsSchema,
} as const satisfies Record<AssistantToolName, z.ZodType>

export type AssistantToolArgs<N extends AssistantToolName> = z.output<
  (typeof ASSISTANT_TOOL_ARGS_SCHEMAS)[N]
>
