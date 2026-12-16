/**
 * @file 首页对话工具：情报中心
 * @description 情报中心相关的 11 个对话工具：行业采集配置、热点资讯、爆款内容、用户画像、采集批次的查询；重跑校验/总结、重新生成画像等 L1 操作；维护行业采集配置与发起资讯/爆款采集（L2，会改动采集配置或调用外部采集服务，只登记待确认单，预检时校验参数并在卡片上列出要写入的配置、关键词、版位与市场）。只调用情报模块导出的服务，写操作前用业务接口自己的请求 schema 补齐默认值并二次校验。
 */
import {
  type AssistantToolArgs,
  AssistantToolName,
  CreateAudiencePersonaRequestSchema,
  CreateIntelCollectionRequestSchema,
  CreateIntelTopicRequestSchema,
  type CreateSocialCollectionRequest,
  CreateSocialCollectionRequestSchema,
  type IntelCollection,
  IntelRetryTarget,
  type SocialVideo,
  UpdateIntelTopicRequestSchema,
} from '@knowframe/shared'
import type { IntelCollectionService } from '@modules/intel/collections/intel-collection.service'
import type { IntelService } from '@modules/intel/intel.service'
import type { AudiencePersonaService } from '@modules/intel/personas/audience-persona.service'
import type { SocialVideoService } from '@modules/intel/social/social-video.service'
import type { IntelTopicService } from '@modules/intel/topics/intel-topic.service'
import type { HomeToolMap, HomeToolPreview } from './home-tool.types'
import { pageSummary } from './tool-result'

export interface IntelToolDeps {
  topics: IntelTopicService
  items: IntelService
  socialVideos: SocialVideoService
  personas: AudiencePersonaService
  collections: IntelCollectionService
}

type IntelToolName =
  | typeof AssistantToolName.LIST_INTEL_TOPICS
  | typeof AssistantToolName.LIST_INTEL_ITEMS
  | typeof AssistantToolName.LIST_SOCIAL_VIDEOS
  | typeof AssistantToolName.GET_SOCIAL_VIDEO
  | typeof AssistantToolName.LIST_AUDIENCE_PERSONAS
  | typeof AssistantToolName.GET_INTEL_COLLECTION
  | typeof AssistantToolName.UPSERT_INTEL_TOPIC
  | typeof AssistantToolName.START_NEWS_COLLECTION
  | typeof AssistantToolName.START_SOCIAL_COLLECTION
  | typeof AssistantToolName.RETRY_INTEL_TASK
  | typeof AssistantToolName.REGENERATE_PERSONA

const socialVideoBrief = (video: SocialVideo) => ({
  id: video.id,
  placement: video.placement,
  title: video.title,
  url: video.url,
  accountName: video.accountName,
  publishedAt: video.publishedAt,
  metrics: video.metrics,
  hookSummary: video.hookSummary,
  contentTags: video.contentTags,
  popularityReason: video.popularityReason,
})

interface TopicFields {
  name?: string
  keywords?: readonly string[]
  hashtags?: readonly string[]
  placements?: readonly string[]
  market?: string
  language?: string | null
  enabled?: boolean
}

const joinTerms = (terms: readonly string[]): string => terms.join('、') || '无'

/** 待确认卡片上列出的配置字段，只列出传入的字段 */
export function describeTopicFields(fields: TopicFields): string {
  return [
    fields.name !== undefined && `名称「${fields.name}」`,
    fields.keywords !== undefined && `关键词 ${joinTerms(fields.keywords)}`,
    fields.hashtags !== undefined && `Hashtag ${joinTerms(fields.hashtags)}`,
    fields.placements !== undefined && `版位 ${joinTerms(fields.placements)}`,
    fields.market !== undefined && `市场 ${fields.market}`,
    fields.language !== undefined && `语言 ${fields.language ?? '不限'}`,
    fields.enabled !== undefined && (fields.enabled ? '启用' : '停用'),
  ]
    .filter((part): part is string => typeof part === 'string')
    .join('；')
}

const languageLabel = (language: string | null): string => language ?? '不限'

/** 爆款采集的实际请求：只给 topicId 时沿用该行业配置的关键词、Hashtag、版位、市场与语言 */
async function resolveSocialRequest(
  deps: IntelToolDeps,
  args: AssistantToolArgs<typeof AssistantToolName.START_SOCIAL_COLLECTION>,
): Promise<CreateSocialCollectionRequest> {
  const topic = args.topicId ? await deps.topics.get(args.topicId) : null
  return CreateSocialCollectionRequestSchema.parse({
    topicId: args.topicId ?? null,
    keywords: args.keywords ?? topic?.keywords,
    hashtags: args.hashtags ?? topic?.hashtags,
    placements: args.placements ?? topic?.placements,
    market: args.market ?? topic?.market,
    language: args.language === undefined ? topic?.language : args.language,
  })
}

async function previewTopicUpsert(
  { id, ...fields }: AssistantToolArgs<typeof AssistantToolName.UPSERT_INTEL_TOPIC>,
  deps: IntelToolDeps,
): Promise<HomeToolPreview> {
  if (id) {
    const changes = UpdateIntelTopicRequestSchema.parse(fields)
    const topic = await deps.topics.get(id)
    return {
      title: `修改行业采集配置「${topic.name}」`,
      warning: `将修改：${describeTopicFields(changes)}`,
      targetRefId: topic.id,
    }
  }
  const request = CreateIntelTopicRequestSchema.parse(fields)
  return {
    title: `新建行业采集配置「${request.name}」`,
    warning: `将新建配置：${describeTopicFields(request)}`,
    targetRefId: null,
  }
}

const collectionSummary = (collection: IntelCollection): string =>
  `批次 ${collection.id.slice(0, 8)} 状态 ${collection.status}，资料 ${collection.itemCount} 条（新增 ${collection.newItemCount}），bot 校验 ${collection.review.status}`

export function createIntelTools(deps: IntelToolDeps): Pick<HomeToolMap, IntelToolName> {
  return {
    [AssistantToolName.LIST_INTEL_TOPICS]: {
      name: AssistantToolName.LIST_INTEL_TOPICS,
      description: '查询行业采集配置（名称、关键词、Hashtag、版位、市场、语言、是否启用）。',
      async execute(args) {
        const page = await deps.topics.list(args)
        return { result: page, summary: pageSummary('行业采集配置', page) }
      },
    },
    [AssistantToolName.LIST_INTEL_ITEMS]: {
      name: AssistantToolName.LIST_INTEL_ITEMS,
      description: '查询已采集的热点资讯（行业动态），可按采集批次、行业配置、市场与语言筛选。',
      async execute(args) {
        const page = await deps.items.list(args)
        return {
          result: {
            ...page,
            items: page.items.map(item => ({
              id: item.id,
              title: item.title,
              excerpt: Array.from(item.content).slice(0, 160).join(''),
              sourceName: item.provenance.sourceName,
              sourceUrl: item.provenance.sourceUrl,
              publishedAt: item.provenance.publishedAt,
              collectionId: item.collectionId,
            })),
          },
          summary: pageSummary('热点资讯', page),
          targetRefId: args.collectionId ?? null,
        }
      },
    },
    [AssistantToolName.LIST_SOCIAL_VIDEOS]: {
      name: AssistantToolName.LIST_SOCIAL_VIDEOS,
      description:
        '查询已采集的各社媒版位爆款内容；sort=views 按播放量倒序，可按版位、平台、行业配置、标签、市场、语言、批次与发布时间筛选。',
      async execute(args) {
        const page = await deps.socialVideos.list(args)
        return {
          result: { ...page, items: page.items.map(socialVideoBrief) },
          summary: pageSummary('爆款内容', page),
        }
      },
    },
    [AssistantToolName.GET_SOCIAL_VIDEO]: {
      name: AssistantToolName.GET_SOCIAL_VIDEO,
      description: '查看一条爆款内容的详情（数据、钩子、标签、样例评论与爆款原因）。',
      async execute(args) {
        const video = await deps.socialVideos.get(args.id)
        return {
          result: { ...socialVideoBrief(video), sampleComments: video.sampleComments },
          summary: `爆款内容「${video.title}」`,
          targetRefId: video.id,
        }
      },
    },
    [AssistantToolName.LIST_AUDIENCE_PERSONAS]: {
      name: AssistantToolName.LIST_AUDIENCE_PERSONAS,
      description: '查询分版位用户画像的最新版本（画像由爆款内容的评论与互动推断）。',
      async execute(args) {
        const page = await deps.personas.list({ ...args, page: 1, latest: true })
        return { result: page, summary: pageSummary('用户画像', page) }
      },
    },
    [AssistantToolName.GET_INTEL_COLLECTION]: {
      name: AssistantToolName.GET_INTEL_COLLECTION,
      description: '查看一个采集批次的状态、资料数、bot 校验结果与爆款规律总结。',
      async execute(args) {
        const collection = await deps.collections.get(args.id)
        return {
          result: collection,
          summary: collectionSummary(collection),
          targetRefId: collection.id,
        }
      },
    },
    [AssistantToolName.UPSERT_INTEL_TOPIC]: {
      name: AssistantToolName.UPSERT_INTEL_TOPIC,
      description:
        '新建（不传 id，必须给 name 与至少一个关键词或 Hashtag）或修改（传 id，只改传入的字段）行业采集配置。只会生成待确认单，由用户确认后才执行。',
      preview: args => previewTopicUpsert(args, deps),
      async execute({ id, ...fields }) {
        const topic = id
          ? await deps.topics.update(id, UpdateIntelTopicRequestSchema.parse(fields))
          : await deps.topics.create(CreateIntelTopicRequestSchema.parse(fields))
        return {
          result: topic,
          summary: `已${id ? '修改' : '新建'}行业采集配置「${topic.name}」`,
          targetRefId: topic.id,
        }
      },
    },
    [AssistantToolName.START_NEWS_COLLECTION]: {
      name: AssistantToolName.START_NEWS_COLLECTION,
      description:
        '按关键词发起一次热点资讯采集（异步执行，会调用外部采集服务）。只会生成待确认单，由用户确认后才执行。',
      async preview(args) {
        const request = CreateIntelCollectionRequestSchema.parse(args)
        return {
          title: `发起热点资讯采集：${joinTerms(request.keywords)}`,
          warning: `将调用外部采集服务抓取资讯：关键词 ${joinTerms(request.keywords)}；市场 ${request.market}；语言 ${languageLabel(request.language)}`,
          targetRefId: request.topicId,
        }
      },
      async execute(args) {
        const collection = await deps.collections.create(
          CreateIntelCollectionRequestSchema.parse(args),
        )
        return {
          result: collection,
          summary: `已发起热点资讯采集：${collection.keywords.join('、')}`,
          targetRefId: collection.id,
        }
      },
    },
    [AssistantToolName.START_SOCIAL_COLLECTION]: {
      name: AssistantToolName.START_SOCIAL_COLLECTION,
      description:
        '发起一次社媒爆款内容采集（异步执行，会调用外部采集服务）；只给 topicId 时沿用该行业配置的关键词、Hashtag、版位、市场与语言。只会生成待确认单，由用户确认后才执行。',
      async preview(args) {
        const request = await resolveSocialRequest(deps, args)
        const terms = joinTerms([...request.keywords, ...request.hashtags])
        return {
          title: `发起爆款内容采集：${terms}`,
          warning: `将调用外部采集服务抓取爆款内容：关键词与 Hashtag ${terms}；版位 ${joinTerms(request.placements)}；市场 ${request.market}；语言 ${languageLabel(request.language)}`,
          targetRefId: request.topicId,
        }
      },
      async execute(args) {
        const request = await resolveSocialRequest(deps, args)
        const collection = await deps.collections.createSocial(request)
        return {
          result: collection,
          summary: `已发起爆款内容采集：${[...collection.keywords, ...collection.hashtags].join('、')}`,
          targetRefId: collection.id,
        }
      },
    },
    [AssistantToolName.RETRY_INTEL_TASK]: {
      name: AssistantToolName.RETRY_INTEL_TASK,
      description:
        '对校验失败或评分表异常的采集批次重新执行 bot 校验（target=review），或重新生成爆款规律总结（target=summary）。',
      async execute(args) {
        const collection =
          args.target === IntelRetryTarget.REVIEW
            ? await deps.collections.retryReview(args.collectionId)
            : await deps.collections.retrySummary(args.collectionId)
        return {
          result: collection,
          summary: `已重新提交批次 ${collection.id.slice(0, 8)} 的${args.target === IntelRetryTarget.REVIEW ? ' bot 校验' : '爆款规律总结'}`,
          targetRefId: collection.id,
        }
      },
    },
    [AssistantToolName.REGENERATE_PERSONA]: {
      name: AssistantToolName.REGENERATE_PERSONA,
      description: '按某版位（及行业配置、市场、语言）已采集的爆款内容重新生成一个用户画像版本。',
      async execute(args) {
        const persona = await deps.personas.regenerate(
          CreateAudiencePersonaRequestSchema.parse({ ...args, topicId: args.topicId ?? null }),
        )
        return {
          result: persona,
          summary: `已提交 ${persona.placement} 用户画像重新生成（v${persona.version}）`,
          targetRefId: persona.id,
        }
      },
    },
  }
}
