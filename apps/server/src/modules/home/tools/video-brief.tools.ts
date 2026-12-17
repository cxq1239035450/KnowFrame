/**
 * @file 对话工具：新建脚本要点与创意方向
 * @description 只在新建脚本会话（video_brief）中提供的 3 个工具：查看创建选项（模板、外贸预设、风格、投放位置、市场、语言、画幅、时长、镜头生成设置、角色卡与行业采集配置的 id 和名称）、整理脚本要点（把提取的字段合并到会话保存的要点上，来源记为对话；自由创作时清除外贸字段；只拒绝本次修改新引入的不合法项，创建前缺少的内容作为提示返回）与提出创意方向（替换方向并清空已选方向）。两个写工具直接写入要点卡片，不需要用户审阅提案；都不创建任务，创建由用户在页面确认。会话 id 取自作用范围，模型参数中没有会话 id。
 */
import { HttpStatus } from '@nestjs/common'
import {
  AssistantToolName,
  applyVideoBriefPatch,
  ErrorCode,
  findMissingVideoBriefItems,
  VIDEO_BRIEF_FIELD_LABELS,
  type VideoBriefFields,
  VideoBriefFieldSource,
  type VideoBriefState,
  validateVideoBrief,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import type { IntelTopicService } from '@modules/intel/topics/intel-topic.service'
import type { VideoBriefOptionsService } from '@modules/video/studio/video-brief-options.service'
import type { AssistantVideoBriefService } from '../assistant/video-brief.service'
import type { HomeToolContext, HomeToolMap } from './home-tool.types'

export interface VideoBriefToolDeps {
  briefs: AssistantVideoBriefService
  options: VideoBriefOptionsService
  topics: IntelTopicService
}

type VideoBriefToolName =
  | typeof AssistantToolName.GET_VIDEO_BRIEF_OPTIONS
  | typeof AssistantToolName.PROPOSE_VIDEO_BRIEF
  | typeof AssistantToolName.PROPOSE_CREATIVE_DIRECTIONS

/** 行业采集配置最多返回的数量 */
const MAX_TOPICS = 50
const OPTIONS_BUDGET = { maxChars: 14_000, maxStringChars: 200, maxArrayItems: 50 }

function conversationOf(context: HomeToolContext): string {
  if (!context.conversationId)
    throw BusinessException.invalidState('该工具只能在新建脚本会话中使用')
  return context.conversationId
}

const invalid = (message: string): BusinessException =>
  new BusinessException(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST)

/** 按新建任务的 schema 校验出的问题，不含创建前缺少的内容（缺少的内容可以继续在对话中补齐） */
export function videoBriefSchemaIssues(state: VideoBriefState): string[] {
  const result = validateVideoBrief(state)
  if (result.ok) return []
  const missing = new Set(findMissingVideoBriefItems(state))
  return result.issues.filter(issue => !missing.has(issue))
}

const labelsOf = (keys: readonly (keyof VideoBriefFields)[]): string[] =>
  keys.map(key => VIDEO_BRIEF_FIELD_LABELS[key])

export function createVideoBriefTools(
  deps: VideoBriefToolDeps,
): Pick<HomeToolMap, VideoBriefToolName> {
  /** 行业与角色卡不存在或已不可用时直接拒绝，避免要点卡片上留下创建时才失败的引用 */
  const checkReferences = async (set: VideoBriefFields): Promise<void> => {
    if (set.topicId) await deps.topics.get(set.topicId)
    if (set.characterIds?.length) await deps.options.checkCharacters(set.characterIds)
  }

  return {
    [AssistantToolName.GET_VIDEO_BRIEF_OPTIONS]: {
      name: AssistantToolName.GET_VIDEO_BRIEF_OPTIONS,
      description:
        '查看创建视频生成任务的可选项与默认值：创作模板、外贸预设（id、名称、用途、所属内容方向、建议时长）与外贸选项取值、内容与画面风格预设、投放位置、目标市场、输出语言、画幅、时长范围、镜头生成方式 / 引导方式 / 模型，以及本企业的行业采集配置与角色卡的 id 和名称。填写枚举字段与 id 前先查看。',
      async execute() {
        const [options, topics] = await Promise.all([
          deps.options.options(),
          deps.topics.list({ page: 1, pageSize: MAX_TOPICS }),
        ])
        return {
          result: {
            ...options,
            topics: topics.items.map(topic => ({ id: topic.id, name: topic.name })),
          },
          summary: `外贸预设 ${options.tradePresets.length} 个，行业 ${topics.items.length} 个，角色 ${options.characters.length} 个`,
          targetRefId: null,
          budget: OPTIONS_BUDGET,
        }
      },
    },
    [AssistantToolName.PROPOSE_VIDEO_BRIEF]: {
      name: AssistantToolName.PROPOSE_VIDEO_BRIEF,
      description:
        '把对话中得到的信息写进右侧的脚本要点卡片：只写需要改动的字段，写入后立即显示在卡片上（来源记为对话）。改为自由创作时会清除外贸字段；外贸字段需要先选外贸预设。本次修改引入不合法的值时整次拒绝并返回原因，修正后重新提交；结果会列出改了哪些字段、创建前还缺什么。不会创建任务。',
      async execute(args, context) {
        const id = conversationOf(context)
        const before = await deps.briefs.load(id)
        await checkReferences(args.set)
        const { state, changed } = applyVideoBriefPatch(
          before,
          args.set,
          VideoBriefFieldSource.CHAT,
        )
        const existing = new Set(videoBriefSchemaIssues(before))
        const introduced = videoBriefSchemaIssues(state).filter(issue => !existing.has(issue))
        if (introduced.length) throw invalid(`要点不合法，没有写入：${introduced.join('；')}`)
        if (changed.length) await deps.briefs.save(id, state)
        const labels = labelsOf(changed)
        const missing = findMissingVideoBriefItems(state)
        return {
          result: {
            changed: labels,
            missing,
            message: changed.length
              ? '已写入右侧要点卡片。用一两句话告诉用户改了什么；缺少的内容继续在对话中补齐。不要声称已经创建任务。'
              : '要点没有变化。',
          },
          summary: changed.length ? `已更新要点：${labels.join('、')}` : '要点没有变化',
          targetRefId: null,
        }
      },
    },
    [AssistantToolName.PROPOSE_CREATIVE_DIRECTIONS]: {
      name: AssistantToolName.PROPOSE_CREATIVE_DIRECTIONS,
      description:
        '提出 2～3 个差异明显的创意方向（编号 D1 起，含标题、开头钩子、结构步骤、卖点顺序与预估镜头数），替换卡片上原有的方向并清空已选方向，由用户在卡片上选择。方向中的产品事实必须来自用户提供的内容或知识库资料。',
      async execute(args, context) {
        const id = conversationOf(context)
        const ids = args.directions.map(direction => direction.id)
        if (new Set(ids).size !== ids.length) throw invalid('创意方向编号不能重复')
        const before = await deps.briefs.load(id)
        await deps.briefs.save(id, {
          ...before,
          directions: args.directions,
          selectedDirectionId: null,
        })
        const titles = args.directions.map(direction => `${direction.id} ${direction.title}`)
        return {
          result: {
            directions: titles,
            message:
              '创意方向已显示在右侧要点卡片上，请用户在卡片上选择一个；不要替用户选择，也不要声称已经创建任务。',
          },
          summary: `提出 ${args.directions.length} 个创意方向：${titles.join('、')}`,
          targetRefId: null,
        }
      },
    },
  }
}
