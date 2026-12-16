/**
 * @file 对话工具：视频草稿查询与修改提案
 * @description 只在视频生成任务的创作助手会话中提供的 7 个工具：6 个只读工具（查看当前草稿、任务图片、生成前审核、素材需求、三视图状态与镜头生成预估）与草稿修改提案（只登记提案，不写入草稿，由用户在页面审阅后应用）。任务 id 取自会话作用范围，模型参数中没有任务 id，也就不能查询或修改其他任务；图片只以别名出现，不返回图片 id、存储位置或地址。
 */
import {
  ASSISTANT_DRAFT_TOOL_MAX_SHOTS,
  AssistantToolCallStatus,
  AssistantToolName,
  describeDraftPatchOp,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import type { VideoDraftAssistantService } from '@modules/video/studio/video-draft-assistant.service'
import type { HomeToolContext, HomeToolMap } from './home-tool.types'

export interface VideoDraftToolDeps {
  drafts: VideoDraftAssistantService
}

type VideoDraftToolName =
  | typeof AssistantToolName.GET_VIDEO_DRAFT
  | typeof AssistantToolName.LIST_VIDEO_IMAGES
  | typeof AssistantToolName.GET_PRODUCTION_REVIEW
  | typeof AssistantToolName.LIST_MATERIAL_NEEDS
  | typeof AssistantToolName.GET_PRODUCT_VIEWS
  | typeof AssistantToolName.PREVIEW_CLIP_PLAN
  | typeof AssistantToolName.PROPOSE_VIDEO_DRAFT_PATCH

/** 草稿中的画面描述较长，单独放宽上限；单次最多 ASSISTANT_DRAFT_TOOL_MAX_SHOTS 镜 */
const DRAFT_BUDGET = { maxChars: 24_000, maxStringChars: 1_200, maxArrayItems: 30 }
const LIST_BUDGET = { maxChars: 8_000, maxStringChars: 500, maxArrayItems: 30 }

function generationOf(context: HomeToolContext): string {
  if (!context.generationId)
    throw BusinessException.invalidState('该工具只能在视频生成任务的创作助手中使用')
  return context.generationId
}

export function createVideoDraftTools(
  deps: VideoDraftToolDeps,
): Pick<HomeToolMap, VideoDraftToolName> {
  return {
    [AssistantToolName.GET_VIDEO_DRAFT]: {
      name: AssistantToolName.GET_VIDEO_DRAFT,
      description: `查看当前任务已保存的草稿：标题、脚本、正负提示词、镜头生成设置，以及镜头的编号、时间、画面、字幕与配图别名。单次最多 ${ASSISTANT_DRAFT_TOOL_MAX_SHOTS} 镜。`,
      async execute(args, context) {
        const id = generationOf(context)
        const draft = await deps.drafts.getDraft(
          id,
          ASSISTANT_DRAFT_TOOL_MAX_SHOTS,
          args.shotNumbers,
        )
        return {
          result: draft,
          summary: `草稿版本 ${draft.draftRevision}，共 ${draft.totalShots} 镜，返回 ${draft.shots.length} 镜`,
          targetRefId: id,
          budget: DRAFT_BUDGET,
        }
      },
    },
    [AssistantToolName.LIST_VIDEO_IMAGES]: {
      name: AssistantToolName.LIST_VIDEO_IMAGES,
      description:
        '查看当前任务的图片：别名（R 普通参考图、M 素材拓展 AI 生成、F 首帧、V 已确认三视图）、名称、来源、生成前审核时缓存的画面描述（没审核过的图片没有描述）以及使用它的镜头编号。',
      async execute(args, context) {
        const id = generationOf(context)
        const images = await deps.drafts.listImages(id, args.aliases)
        return {
          result: { images },
          summary: `共 ${images.length} 张图片`,
          targetRefId: id,
          budget: LIST_BUDGET,
        }
      },
    },
    [AssistantToolName.GET_PRODUCTION_REVIEW]: {
      name: AssistantToolName.GET_PRODUCTION_REVIEW,
      description:
        '查看生成前审核：结论、总分、素材 / 剧本 / 运镜三个维度的分数与意见、问题列表（ref 中的 S3 表示第 3 镜），以及审核是否仍对应当前草稿。',
      async execute(_args, context) {
        const id = generationOf(context)
        const review = await deps.drafts.getProductionReview(id)
        return {
          result: review,
          summary:
            review.verdict === undefined
              ? '还没有审核结论'
              : `审核结论 ${review.verdict}（${review.score} 分），${review.current ? '对应当前草稿' : '已失效'}`,
          targetRefId: id,
          budget: LIST_BUDGET,
        }
      },
    },
    [AssistantToolName.LIST_MATERIAL_NEEDS]: {
      name: AssistantToolName.LIST_MATERIAL_NEEDS,
      description:
        '查看素材拓展需求：名称、用途、提示词、目标镜头编号、状态、生成的图片别名与各版本（哪一版已采用）。',
      async execute(_args, context) {
        const id = generationOf(context)
        const result = await deps.drafts.listMaterialNeeds(id)
        return {
          result,
          summary: `素材需求 ${result.items.length} 项${result.proposing ? '，Agent 正在分析' : ''}`,
          targetRefId: id,
          budget: LIST_BUDGET,
        }
      },
    },
    [AssistantToolName.GET_PRODUCT_VIEWS]: {
      name: AssistantToolName.GET_PRODUCT_VIEWS,
      description:
        '查看产品三视图设定图：是否已确认或已确认无需三视图、是否正在生成、当前版本与版本数。',
      async execute(_args, context) {
        const id = generationOf(context)
        const result = await deps.drafts.getProductViews(id)
        return {
          result,
          summary: result.skipped
            ? '已确认无需三视图'
            : result.confirmed
              ? '三视图已确认'
              : '三视图未确认',
          targetRefId: id,
        }
      },
    },
    [AssistantToolName.PREVIEW_CLIP_PLAN]: {
      name: AssistantToolName.PREVIEW_CLIP_PLAN,
      description:
        '按已保存的草稿预估镜头生成：分几段、哪些新生成（付费）、哪些复用已有素材，以及新生成的计费秒数。只预估，不提交生成；当前版本没有通过生成前审核时会返回原因。',
      async execute(_args, context) {
        const id = generationOf(context)
        const plan = await deps.drafts.previewClipPlan(id)
        return {
          result: plan,
          summary: `共 ${plan.segments} 段，新生成 ${plan.newSegments} 段 ${plan.newSeconds} 秒，复用 ${plan.reusedSegments} 段`,
          targetRefId: id,
          budget: LIST_BUDGET,
        }
      },
    },
    [AssistantToolName.PROPOSE_VIDEO_DRAFT_PATCH]: {
      name: AssistantToolName.PROPOSE_VIDEO_DRAFT_PATCH,
      description:
        '修改草稿的唯一方式：提出一份修改提案（改标题、脚本与提示词，改镜头画面、字幕与选项，插入 / 删除 / 移动镜头，调整全部镜头时长，绑定或移除配图，改镜头生成设置）。服务端按当前已保存的草稿预演，有问题时返回逐项原因，修正后重新提出；登记成功后由用户在页面审阅、勾选并应用，你不能替用户应用。同一会话中新的提案会让未处理的旧提案失效。不能修改发布文案、上传或删除图片、确认三视图。',
      async execute(args, context) {
        const id = generationOf(context)
        const proposal = await deps.drafts.proposeDraftPatch(id, args)
        return {
          result: {
            status: AssistantToolCallStatus.PROPOSED,
            baseRevision: proposal.baseRevision,
            ops: proposal.ops.map(op => `${op.id} ${describeDraftPatchOp(op)}`),
            message:
              '已登记修改提案，等待用户在页面审阅并应用。不要声称已经修改；用简短的话说明改了什么、为什么，用户处理后下一轮对话会告诉你结果。',
          },
          summary: `提案 ${proposal.ops.length} 项，基于草稿版本 ${proposal.baseRevision}`,
          targetRefId: id,
          proposal,
        }
      },
    },
  }
}
