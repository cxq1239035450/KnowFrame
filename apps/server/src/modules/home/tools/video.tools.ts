/**
 * @file 首页对话工具：视频生成与发布
 * @description 提供生成任务与发布数据查询、异步创建和改写脚本，以及修改文案、渲染和发布的待确认操作。分镜资源只返回名称和类别，仅当前版本已完成生成前审核时可登记渲染确认单；审核结论不是通过时确认单会写明结论，用户确认执行即代表接受审核意见继续生成。
 */
import {
  AssistantToolName,
  auditScorecard,
  CreateVideoGenerationRequestSchema,
  CreateVideoPublicationsRequestSchema,
  findVideoProductionGuardIssue,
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
  productionReviewCurrent: generation.productionReviewCurrent,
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

export const PRODUCTION_REVIEW_GUIDE =
  '请到「生成视频」选择该任务，确认产品三视图，完成素材、剧本和运镜的 Bot 审核。可以按建议补充素材或重新生成脚本，修改后请重新审核。'

export const SCRIPT_NEXT_STEP =
  '脚本在后台生成，完成后会在对话中通知。视频尚未生成，请勿调用渲染工具或声称正在渲染。提醒用户等脚本写好后，' +
  PRODUCTION_REVIEW_GUIDE

const SCRIPT_FOLLOW_UP_HINT = '脚本写好后会在对话中提醒你完成生成前审核'

const clip = (text: string, max: number): string => {
  const chars = Array.from(text)
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : text
}

const COPY_PREVIEW_MAX_CHARS = 120

/** 修改发布文案的待确认说明：新文案、新 Hashtag 与将被覆盖的当前内容 */
export function describePublishCopyEdits(
  generation: Pick<VideoGeneration, 'publishCopy' | 'hashtags'>,
  edits: { publishCopy?: string; hashtags?: readonly string[] },
): string {
  const parts: string[] = []
  if (edits.publishCopy !== undefined) {
    parts.push(
      edits.publishCopy
        ? `新文案：${clip(edits.publishCopy, COPY_PREVIEW_MAX_CHARS)}`
        : '将清空发布文案',
    )
    if (generation.publishCopy) parts.push(`当前文案：${clip(generation.publishCopy, 40)}`)
  }
  if (edits.hashtags !== undefined) {
    parts.push(`新 Hashtag：${edits.hashtags.join(' ') || '无'}`)
    if (generation.hashtags.length > 0) parts.push(`当前 Hashtag：${generation.hashtags.join(' ')}`)
  }
  return parts.join('；')
}

const generationLabel = (generation: VideoGeneration): string =>
  generation.title ? `「${generation.title}」` : generation.id.slice(0, 8)

/** 渲染前提示：镜头总是付费生成（附规格、声音开关与字幕烧录开关），以及生成前审核缺失、未通过或评分表自身异常 */
export function renderWarning(generation: VideoGeneration): string | null {
  const scorecard = generation.scriptReview.scorecard
  const notes: string[] = []
  const spec = [generation.clipResolution, generation.clipModel].filter(Boolean).join(' · ')
  notes.push(
    `渲染会通过 ComfyUI 生成镜头${spec ? `（${spec}）` : ''}，新镜头会调用付费服务，已有素材会复用；` +
      (generation.clipAudio ? '已开启原生声音（环境声与动作声）' : '未开启原生声音，成片为静音') +
      '；' +
      (generation.captionsEnabled ? '成片烧录字幕' : '成片不烧录字幕（脚本中的字幕只供参考）'),
  )
  if (!scorecard)
    return [...notes, '当前脚本还没有生成前审核结果，渲染前请确认已人工检查脚本'].join('；')
  if (scorecard.verdict !== ScorecardVerdict.PASS) {
    notes.push(
      `生成前审核结论为${SCORECARD_VERDICT_LABELS[scorecard.verdict]}（${scorecard.score} 分），建议先改写脚本；确认执行即表示接受审核意见仍要生成`,
    )
  }
  notes.push(...auditScorecard(scorecard).map(item => `Bot 评分表异常：${item.message}`))
  return notes.length > 0 ? notes.join('；') : null
}

export function createVideoTools(deps: VideoToolDeps): Pick<HomeToolMap, VideoToolName> {
  return {
    [AssistantToolName.LIST_VIDEO_GENERATIONS]: {
      name: AssistantToolName.LIST_VIDEO_GENERATIONS,
      description:
        '查询视频生成任务（状态、标题、版位、生成前审核结论、最近成片），按创建时间倒序。',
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
      description:
        '查看一个视频生成任务的脚本、分镜、发布文案、Bot 审核意见、当前版本是否已审核及最近成片。',
      async execute(args) {
        const generation = await deps.generations.get(args.id)
        return {
          result: {
            ...generationBrief(generation),
            reviewIssues: generation.scriptReview.scorecard?.issues,
            shots: generation.shots.map(({ startSec, endSec, visual, caption, resources }) => ({
              startSec,
              endSec,
              visual,
              caption,
              ...(resources?.length && {
                resources: resources.map(({ name, kind }) => ({ name, kind })),
              }),
            })),
          },
          summary: `视频生成任务${generationLabel(generation)}状态 ${generation.status}`,
          targetRefId: generation.id,
        }
      },
    },
    [AssistantToolName.GET_PUBLICATION_STATS]: {
      name: AssistantToolName.GET_PUBLICATION_STATS,
      description:
        '查询成片发布数据汇总（播放、互动、完播率）与发布记录，可按平台、版位、状态与成片筛选。',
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
          result: { ...generationBrief(generation), nextStep: SCRIPT_NEXT_STEP },
          summary: `已创建视频脚本任务（${generation.placement}，${generation.durationSec} 秒），${SCRIPT_FOLLOW_UP_HINT}`,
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
          result: { ...generationBrief(generation), nextStep: SCRIPT_NEXT_STEP },
          summary: `已开始按修改意见重新编写${generationLabel(generation)}的脚本，${SCRIPT_FOLLOW_UP_HINT}`,
          targetRefId: generation.id,
        }
      },
    },
    [AssistantToolName.UPDATE_PUBLISH_COPY]: {
      name: AssistantToolName.UPDATE_PUBLISH_COPY,
      description:
        '修改某个生成任务的发布文案或推荐 Hashtag（不影响脚本与成片，但会覆盖当前文案并用于后续发布）。只会生成待确认单，由用户确认后才执行。',
      async preview({ id, ...edits }) {
        const request = UpdateVideoPublishCopyRequestSchema.parse(edits)
        const generation = await deps.generations.get(id)
        return {
          title: `修改${generationLabel(generation)}的发布文案`,
          warning: describePublishCopyEdits(generation, request),
          targetRefId: generation.id,
        }
      },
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
        '当前素材、剧本和运镜已完成 Bot 审核后才可申请渲染。新镜头会付费生成，须用户确认后执行。',
      async preview(args) {
        const generation = await deps.generations.get(args.id)
        if (!generation.script || !generation.videoPrompt) {
          throw BusinessException.invalidState('该生成任务还没有脚本和提示词，无法渲染')
        }
        if (generation.running) {
          throw BusinessException.invalidState('该生成任务正在执行，请完成后再渲染')
        }
        if (generation.productionReviewCurrent !== true) {
          throw BusinessException.invalidState(PRODUCTION_REVIEW_GUIDE)
        }
        const guardIssue = findVideoProductionGuardIssue({
          script: generation.script,
          publishCopy: generation.publishCopy,
          shots: generation.shots,
        })
        if (guardIssue) throw BusinessException.invalidState(guardIssue)
        return {
          title: `渲染成片${generationLabel(generation)}`,
          warning: renderWarning(generation),
          targetRefId: generation.id,
        }
      },
      async execute(args) {
        // 待确认单的提示已写明审核结论，用户点击确认即视为接受未通过的审核意见。
        const generation = await deps.generations.render(args.id, { skipReview: true })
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
