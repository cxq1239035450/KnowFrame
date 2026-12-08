/**
 * @file 首页对话工具：视频生成与发布
 * @description 视频相关的 8 个对话工具：生成任务与发布数据的查询、创建脚本任务 / 改写脚本 / 修改发布文案（L1），以及按当前脚本渲染成片与发布成片到社媒（L2，只登记待确认单；预检时提示 Bot 脚本校验结论、评分表异常与对外发布不可撤回）。只调用视频模块导出的服务。
 */
import {
  AssistantToolName,
  auditScorecard,
  CreateVideoGenerationRequestSchema,
  CreateVideoPublicationsRequestSchema,
  SCORECARD_VERDICT_LABELS,
  ScorecardVerdict,
  UpdateVideoPublishCopyRequestSchema,
  type VideoGeneration,
  VideoPublicationSort,
  VideoPublicationStatus,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import type { VideoPublicationService } from '@modules/video/publish/video-publication.service'
import type { VideoGenerationService } from '@modules/video/studio/video-generation.service'
import type { HomeToolMap } from './home-tool.types'
import { pageSummary } from './tool-result'

export interface VideoToolDeps {
  generations: VideoGenerationService
  publications: VideoPublicationService
}

type VideoToolName =
  | typeof AssistantToolName.LIST_VIDEO_GENERATIONS
  | typeof AssistantToolName.GET_VIDEO_GENERATION
  | typeof AssistantToolName.GET_PUBLICATION_STATS
  | typeof AssistantToolName.CREATE_VIDEO_SCRIPT
  | typeof AssistantToolName.REVISE_VIDEO_SCRIPT
  | typeof AssistantToolName.UPDATE_PUBLISH_COPY
  | typeof AssistantToolName.RENDER_VIDEO_GENERATION
  | typeof AssistantToolName.PUBLISH_VIDEO_RENDER

const generationBrief = (generation: VideoGeneration) => ({
  id: generation.id,
  status: generation.status,
  failedStage: generation.failedStage,
  error: generation.error,
  title: generation.title,
  placement: generation.placement,
  market: generation.market,
  outputLanguage: generation.outputLanguage,
  durationSec: generation.durationSec,
  script: generation.script,
  publishCopy: generation.publishCopy,
  hashtags: generation.hashtags,
  scriptReview: generation.scriptReview.scorecard
    ? {
        status: generation.scriptReview.status,
        verdict: generation.scriptReview.scorecard.verdict,
        score: generation.scriptReview.scorecard.score,
      }
    : { status: generation.scriptReview.status },
  renderId: generation.renderId,
  running: generation.running,
  createdAt: generation.createdAt,
})

const generationLabel = (generation: VideoGeneration): string =>
  generation.title ? `「${generation.title}」` : generation.id.slice(0, 8)

/** 渲染前提示 Bot 脚本校验未通过或评分表自身异常 */
export function renderWarning(generation: VideoGeneration): string | null {
  const scorecard = generation.scriptReview.scorecard
  if (!scorecard) return '当前脚本还没有 Bot 校验结果，渲染前请确认已人工检查脚本'
  const notes: string[] = []
  if (scorecard.verdict !== ScorecardVerdict.PASS) {
    notes.push(
      `Bot 脚本校验结论为${SCORECARD_VERDICT_LABELS[scorecard.verdict]}（${scorecard.score} 分），建议先改写脚本`,
    )
  }
  notes.push(...auditScorecard(scorecard).map(item => `Bot 评分表异常：${item.message}`))
  return notes.length > 0 ? notes.join('；') : null
}

export function createVideoTools(deps: VideoToolDeps): Pick<HomeToolMap, VideoToolName> {
  return {
    [AssistantToolName.LIST_VIDEO_GENERATIONS]: {
      name: AssistantToolName.LIST_VIDEO_GENERATIONS,
      description: '查询视频生成任务（状态、标题、版位、脚本校验结论、最近成片），按创建时间倒序。',
      async execute(args) {
        const page = await deps.generations.list(args)
        return {
          result: {
            ...page,
            items: page.items.map(item => ({ ...generationBrief(item), script: undefined })),
          },
          summary: pageSummary('视频生成任务', page),
        }
      },
    },
    [AssistantToolName.GET_VIDEO_GENERATION]: {
      name: AssistantToolName.GET_VIDEO_GENERATION,
      description: '查看一个视频生成任务的脚本、分镜、发布文案、Bot 脚本校验与最近成片。',
      async execute(args) {
        const generation = await deps.generations.get(args.id)
        return {
          result: { ...generationBrief(generation), shots: generation.shots },
          summary: `视频生成任务${generationLabel(generation)}状态 ${generation.status}`,
          targetRefId: generation.id,
        }
      },
    },
    [AssistantToolName.GET_PUBLICATION_STATS]: {
      name: AssistantToolName.GET_PUBLICATION_STATS,
      description: '查询成片发布数据汇总（播放、互动、完播率）与发布记录，可按平台、版位、状态与成片筛选。',
      async execute({ sort, pageSize, ...filters }) {
        const [stats, page] = await Promise.all([
          deps.publications.stats(filters),
          deps.publications.list({ ...filters, sort, page: 1, pageSize }),
        ])
        return {
          result: { stats, publications: page },
          summary: `发布记录共 ${stats.total} 条（已发布 ${stats.published}），总播放 ${stats.views}`,
          targetRefId: filters.renderId ?? null,
        }
      },
    },
    [AssistantToolName.CREATE_VIDEO_SCRIPT]: {
      name: AssistantToolName.CREATE_VIDEO_SCRIPT,
      description:
        '依据知识库、用户画像与爆款规律创建一个短视频脚本生成任务（异步执行，只写脚本，不渲染、不发布）。',
      async execute(args) {
        const generation = await deps.generations.create(
          CreateVideoGenerationRequestSchema.parse(args),
        )
        return {
          result: generationBrief(generation),
          summary: `已创建视频脚本任务（${generation.placement}，${generation.durationSec} 秒）`,
          targetRefId: generation.id,
        }
      },
    },
    [AssistantToolName.REVISE_VIDEO_SCRIPT]: {
      name: AssistantToolName.REVISE_VIDEO_SCRIPT,
      description: '按修改意见重新编写某个生成任务的脚本（异步执行）。',
      async execute(args) {
        const generation = await deps.generations.regenerateScript(args.id, {
          revisionNote: args.revisionNote,
        })
        return {
          result: generationBrief(generation),
          summary: `已按修改意见重新编写${generationLabel(generation)}的脚本`,
          targetRefId: generation.id,
        }
      },
    },
    [AssistantToolName.UPDATE_PUBLISH_COPY]: {
      name: AssistantToolName.UPDATE_PUBLISH_COPY,
      description: '修改某个生成任务的发布文案或推荐 Hashtag（不影响脚本与成片）。',
      async execute({ id, ...edits }) {
        const generation = await deps.generations.updatePublishCopy(
          id,
          UpdateVideoPublishCopyRequestSchema.parse(edits),
        )
        return {
          result: generationBrief(generation),
          summary: `已修改${generationLabel(generation)}的发布文案`,
          targetRefId: generation.id,
        }
      },
    },
    [AssistantToolName.RENDER_VIDEO_GENERATION]: {
      name: AssistantToolName.RENDER_VIDEO_GENERATION,
      description:
        '按当前脚本把生成任务渲染成片（耗时较长）。高影响操作：只会生成待确认单，由用户确认后才执行。',
      async preview(args) {
        const generation = await deps.generations.get(args.id)
        if (!generation.script || !generation.videoPrompt) {
          throw BusinessException.invalidState('该生成任务还没有脚本和提示词，无法渲染')
        }
        if (generation.running) {
          throw BusinessException.invalidState('该生成任务正在执行，请完成后再渲染')
        }
        return {
          title: `渲染成片${generationLabel(generation)}`,
          warning: renderWarning(generation),
          targetRefId: generation.id,
        }
      },
      async execute(args) {
        const generation = await deps.generations.render(args.id, {})
        return {
          result: generationBrief(generation),
          summary: `已提交${generationLabel(generation)}的成片渲染`,
          targetRefId: generation.id,
        }
      },
    },
    [AssistantToolName.PUBLISH_VIDEO_RENDER]: {
      name: AssistantToolName.PUBLISH_VIDEO_RENDER,
      description:
        '把成片发布到社媒投放位置（对外公开，发布后无法撤回）。高影响操作：只会生成待确认单，由用户确认后才执行。',
      async preview(args) {
        const existing = await deps.publications.list({
          renderId: args.renderId,
          sort: VideoPublicationSort.RECENT,
          page: 1,
          pageSize: 20,
        })
        const published = existing.items
          .filter(
            item =>
              args.placements.includes(item.placement) &&
              item.status === VideoPublicationStatus.PUBLISHED,
          )
          .map(item => item.placement)
        const notes = ['将对外公开发布到社媒平台，发布后无法撤回，请先在视频生成页预览成片']
        if (published.length > 0) notes.push(`${published.join('、')} 已发布过，不会重复发布`)
        return {
          title: `发布成片到 ${args.placements.join('、')}`,
          warning: notes.join('；'),
          targetRefId: args.renderId,
        }
      },
      async execute(args) {
        const result = await deps.publications.create(
          CreateVideoPublicationsRequestSchema.parse(args),
        )
        return {
          result: { submitted: result.submitted, existing: result.existing },
          summary:
            result.submitted.length > 0
              ? `已提交发布：${result.submitted.join('、')}${result.existing.length > 0 ? `；保持不变：${result.existing.join('、')}` : ''}`
              : `没有新的发布：${result.existing.join('、')} 已发布或发布中`,
          targetRefId: args.renderId,
        }
      },
    },
  }
}
