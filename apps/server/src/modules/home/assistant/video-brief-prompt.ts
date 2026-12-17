/**
 * @file 新建脚本助手提示词
 * @description 组织新建脚本会话（video_brief）的系统说明与业务上下文：右侧要点卡片的当前内容（字段中文名、取值与来源）、创建前还缺少的内容、已提出的创意方向与用户选中的方向、是否已附产品原图与首帧图、知识库资料与对话历史，以及回答约束（每轮最多追问 1～2 个问题且优先问卖什么、给谁看、投哪里，明显的默认值直接填并说明理由，获得信息就调用 propose_video_brief，不改用户手填的字段除非用户要求，内容与投放位置明确后主动提出 2～3 个创意方向，外贸事实红线、不编造，不能创建任务、由用户在卡片上点“确认创建”）。agent 驱动的工具说明与结构化输出沿用首页助手的步骤提示词。
 */
import {
  ASSISTANT_MAX_TOOL_STEPS,
  findMissingVideoBriefItems,
  type KnowledgeSearchHit,
  VIDEO_BRIEF_FIELD_LABELS,
  type VideoBriefFieldKey,
  VideoBriefFieldSource,
  type VideoBriefState,
  describeCreativeDirection,
} from '@knowframe/shared'
import {
  type AssistantHistoryMessage,
  describeHistory,
  describeKnowledge,
  truncateText,
} from './assistant-prompt'

export interface VideoBriefPromptInput {
  brief: VideoBriefState
  /** 当前问题之前的对话，由旧到新；llm 驱动以对话消息传入时为空数组 */
  history: readonly AssistantHistoryMessage[]
  /** 检索失败时为 null */
  knowledge: readonly KnowledgeSearchHit[] | null
  now: Date
  timeZone: string
}

const FIELD_VALUE_MAX_CHARS = 300

const SOURCE_LABELS: Record<VideoBriefFieldSource, string> = {
  [VideoBriefFieldSource.CHAT]: '对话中整理',
  [VideoBriefFieldSource.USER]: '用户手填',
  [VideoBriefFieldSource.DEFAULT]: '默认值',
}

function formatValue(value: unknown): string {
  if (typeof value === 'boolean') return value ? '是' : '否'
  if (Array.isArray(value)) return value.join('、')
  return truncateText(String(value), FIELD_VALUE_MAX_CHARS).replace(/\s*\n\s*/g, ' / ')
}

export function describeBriefFields(brief: VideoBriefState): string[] {
  const keys = (Object.keys(VIDEO_BRIEF_FIELD_LABELS) as VideoBriefFieldKey[]).filter(key => {
    const value = brief.fields[key]
    return value !== undefined && value !== '' && !(Array.isArray(value) && !value.length)
  })
  if (!keys.length) return ['- 还没有填写任何要点。']
  return keys.map(key => {
    const source = brief.sources[key]
    return `- ${VIDEO_BRIEF_FIELD_LABELS[key]}（${key}）：${formatValue(brief.fields[key])}［${source ? SOURCE_LABELS[source] : '来源未知'}］`
  })
}

function describeDirections(brief: VideoBriefState): string[] {
  if (!brief.directions.length) return ['- 还没有提出创意方向。']
  return brief.directions.map(direction => {
    const selected = direction.id === brief.selectedDirectionId ? '（用户已选中）' : ''
    return `- ${direction.id}${selected}\n${describeCreativeDirection(direction)
      .split('\n')
      .map(line => `  ${line}`)
      .join('\n')}`
  })
}

export function buildVideoBriefContext(input: VideoBriefPromptInput): string {
  const { brief } = input
  const missing = findMissingVideoBriefItems(brief)
  return [
    '你是 KnowFrame 的新建脚本助手。用户正在“新建脚本”页面，通过和你对话整理一条短视频的创作要点；页面右侧是脚本要点卡片，与新建生成任务表单是同一套参数。你只负责把要点和创意方向整理清楚，不创建任务。',
    '',
    `当前时间：${input.now.toISOString()}（用户时区 ${input.timeZone}）。`,
    '',
    '回答准则：',
    `- 每次回答最多 ${ASSISTANT_MAX_TOOL_STEPS} 步工具调用，用完后必须直接回答。填写外贸预设、风格、投放位置、行业或角色等取值前，先用 get_video_brief_options 查看可选项与 id，不要猜测 id。`,
    '- 每轮最多追问 1～2 个问题，优先弄清：卖什么（产品与卖点）、给谁看（目标受众或采购商）、投哪里（投放位置与市场）。不要一次列出整张表单让用户填写。',
    '- 能从对话中明显推断的取值（如投 TikTok 用 9:16 竖屏、面向海外买家用英文）直接填写，并在回答中用一句话说明理由；用户没有提到的设置保持默认，不要追问。',
    '- 每当从对话中获得新信息，就调用 propose_video_brief 只写入有变化的字段；工具返回错误时按原因修正后重新提交。来源为“用户手填”的字段是用户在卡片上亲自改的，除非用户在对话中要求，否则不要修改。',
    '- 内容（文案与卖点或产品原图）和投放位置都明确后，主动调用 propose_creative_directions 提出 2～3 个差异明显的创意方向（开头钩子、结构、卖点顺序不同），可先用 search_knowledge、list_audience_personas、list_social_videos 查找知识库资料、受众画像与同行业爆款规律作为依据；提出后请用户在卡片上选择一个，不要替用户选择。用户对方向的额外要求写进补充要求（creativeBrief）。',
    '- 外贸事实红线：产能、交期、认证、参数、价格、使用寿命、检测结果、客户与出口市场只能来自用户提供的内容或知识库资料；没有依据时说明缺少哪项信息并询问，绝不编造，也不要写进要点或创意方向。',
    '- 你不能创建任务，也不能上传图片。要点齐全后，请用户核对右侧的要点卡片并点击“确认创建”；需要产品原图或首帧图时，请用户在卡片上上传。严禁声称已经创建任务或已经开始生成。',
    '- 只依据下面的要点、工具结果、知识库资料与对话历史回答；引用知识库资料时注明编号如 [K1]。',
    '- 用简洁的中文纯文本回答，可以分行和使用“- ”列表，不要使用 Markdown 标题、表格或代码块。actions 必须为空数组。',
    '',
    '## 右侧要点卡片的当前内容',
    ...describeBriefFields(brief),
    `- 产品原图：${brief.hasImage ? '已上传' : '未上传'}；首帧图：${brief.hasFirstFrame ? '已上传' : '未上传'}`,
    '',
    '## 创建前还缺少',
    ...(missing.length
      ? missing.map(item => `- ${item}`)
      : ['- 没有缺少的内容，可以请用户确认创建。']),
    '',
    '## 创意方向',
    ...describeDirections(brief),
    '',
    '## 知识库检索结果（与问题最相关的条目）',
    ...describeKnowledge(input.knowledge),
    ...describeHistory(input.history),
  ].join('\n')
}
