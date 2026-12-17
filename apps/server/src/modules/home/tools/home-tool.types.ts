/**
 * @file 首页对话工具类型
 * @description 定义首页 Agent 对话工具的执行定义：工具说明（提供给模型）、执行函数（按会话作用范围拿到当前视频生成任务或新建脚本会话，调用各业务模块导出的服务，返回给模型的结果、结果的裁剪上限、给用户看的摘要，以及提案工具登记的草稿修改提案）以及 L2 工具登记待确认单前的预检（读取目标对象、给出风险提示）。风险分级、所属功能页与中文名称统一取自 shared 常量。
 */
import type { AssistantToolArgs, AssistantToolName, VideoDraftProposal } from '@knowframe/shared'

export interface HomeToolOutcome {
  /** 返回给模型的结果，由注册表裁剪后序列化 */
  result: unknown
  /** 给用户看的一句话结果摘要 */
  summary: string
  /** 查询或操作对象的 id（新建时为新对象的 id） */
  targetRefId?: string | null
  /** 结果写入模型上下文时的裁剪上限，不提供时使用默认上限 */
  budget?: ToolResultBudget
  /** proposal 分级工具登记的草稿修改提案，记录在工具调用上供页面审阅与应用；不带提案的 proposal 工具（脚本要点）直接生效，记录为 executed */
  proposal?: VideoDraftProposal
}

export interface ToolResultBudget {
  maxChars?: number
  maxStringChars?: number
  maxArrayItems?: number
}

/** 工具执行时所在会话的作用范围；视频草稿工具只能在视频生成任务的会话中执行，脚本要点工具只能在新建脚本会话中执行 */
export interface HomeToolContext {
  generationId?: string
  conversationId?: string
}

export interface HomeToolPreview {
  /** 待确认卡片的标题，不提供时使用工具中文名 */
  title?: string
  /** 风险提示（如双审分歧、Bot 评分异常、对外发布不可撤回） */
  warning: string | null
  targetRefId?: string | null
}

export interface HomeToolDefinition<N extends AssistantToolName = AssistantToolName> {
  name: N
  /** 提供给模型的工具说明 */
  description: string
  execute(args: AssistantToolArgs<N>, context: HomeToolContext): Promise<HomeToolOutcome>
  /** 只有 L2 工具需要：目标不存在或状态不允许时抛错，不登记待确认单 */
  preview?(args: AssistantToolArgs<N>): Promise<HomeToolPreview>
}

export type HomeToolMap = { [N in AssistantToolName]: HomeToolDefinition<N> }
