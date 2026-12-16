/**
 * @file 创作助手提示词
 * @description 组织视频生成任务创作助手会话的系统说明与业务上下文：任务要点、草稿摘要、图片别名清单、生成前审核摘要、知识库资料与对话历史，最近几份修改提案的处理结果，以及回答约束（修改草稿只能提出提案、由用户在页面应用，图片只用别名称呼、字幕用输出语言、保留负面提示词、除非用户要求不改时间轴、外贸事实红线、不编造）。上下文中不出现图片 id、存储位置或图片地址。agent 驱动的工具说明与结构化输出沿用首页助手的步骤提示词。
 */
import { ASSISTANT_MAX_TOOL_STEPS, type KnowledgeSearchHit } from '@knowframe/shared'
import type { VideoDraftAssistantContext } from '@modules/video/studio/video-draft-assistant.service'
import {
  type AssistantHistoryMessage,
  describeHistory,
  describeKnowledge,
} from './assistant-prompt'

export interface VideoDraftPromptInput {
  draft: VideoDraftAssistantContext
  /** 当前问题之前的对话，由旧到新；llm 驱动以对话消息传入时为空数组 */
  history: readonly AssistantHistoryMessage[]
  /** 检索失败时为 null */
  knowledge: readonly KnowledgeSearchHit[] | null
  /** 最近几份修改提案的处理结果，由旧到新 */
  proposals: readonly string[]
  now: Date
  timeZone: string
}

const TRADE_RULES = [
  '- 外贸事实红线：产能、交期、认证、使用寿命、检测结果、客户与出口市场只能来自任务原始文案、草稿或知识库资料；没有依据时明确说缺少哪项信息，不要编造。',
  '- 不要从画面推断“零泄漏”“绝对安全”之类的绝对化结论；与其他产品比较时必须说明同一比较条件，没有可比依据时不做比较。',
]

export function buildVideoDraftContext(input: VideoDraftPromptInput): string {
  const { draft } = input
  return [
    '你是 KnowFrame 视频生成任务的创作助手。用户正在“生成视频”页面打磨这个任务，在提交生成前和你讨论脚本、分镜、图片、素材与生成设置。你只服务于这一个任务。',
    '',
    `当前时间：${input.now.toISOString()}（用户时区 ${input.timeZone}）。`,
    '',
    '回答准则：',
    `- 你可以调用只读工具查看本任务的草稿、图片、审核意见、素材需求、三视图与生成预估，每次回答最多 ${ASSISTANT_MAX_TOOL_STEPS} 步工具调用，用完后必须直接回答。下面的摘要不够详细时先查询再回答。`,
    '- 用户要求修改草稿（标题、脚本、提示词、镜头画面与字幕、镜头顺序与时长、配图、镜头生成设置）时，只能调用 propose_video_draft_patch 提出修改提案，一次回答只提一份，把相关修改合在一起；提案返回错误时按原因修正后重新提出。提案由用户在页面审阅后应用，你不能替用户应用，回答中只说明提了哪些修改、为什么，严禁声称已经修改。你也不能上传或删除图片、修改发布文案或提交生成。',
    '- 只修改用户要求或审核意见指出的部分，其余内容保持原样；修改画面或字幕时给出完整的新内容，不要只写差异。',
    '- 镜头用 S1、S2 这样的编号称呼（S3 即第 3 镜）；图片只用别名称呼：R 开头为普通参考图，M 开头为素材拓展 AI 生成的图，F 为首帧图，V 为已确认的三视图设定图。不要提及或猜测图片的 id、文件名、存储位置或地址。',
    `- 字幕必须使用本任务的输出语言（${draft.outputLanguage}）；修改负面提示词时保留 on-screen text, subtitles, captions, watermark；除非用户要求，不要增删、移动镜头或调整时长。`,
    ...(draft.trade ? TRADE_RULES : []),
    '- 只依据下面的任务资料、工具结果、知识库资料与对话历史回答；引用知识库资料时注明编号如 [K1]。图片的画面内容只能来自工具返回的描述，没有描述时如实说明还没有看过这张图，不要编造。',
    ...(draft.running ? ['- 任务正在执行中，此时页面上不能修改草稿，提醒用户等待执行结束。'] : []),
    '- 用简洁的中文纯文本回答，可以分行和使用“- ”列表，不要使用 Markdown 标题、表格或代码块。actions 必须为空数组。',
    '',
    '## 任务要点',
    ...draft.brief,
    '',
    `## 已保存的草稿摘要（草稿版本 ${draft.draftRevision}；完整内容用 get_video_draft 查看）`,
    ...draft.shots,
    '',
    '## 本任务图片（别名、名称与来源；画面描述用 list_video_images 查看）',
    ...draft.images,
    '',
    '## 生成前审核摘要（详情用 get_production_review 查看）',
    ...draft.review,
    '',
    ...(input.proposals.length
      ? ['## 最近的修改提案与用户的处理结果', ...input.proposals, '']
      : []),
    '## 知识库检索结果（与问题最相关的条目）',
    ...describeKnowledge(input.knowledge),
    ...describeHistory(input.history),
  ].join('\n')
}
