/**
 * @file 首页对话工具类型
 * @description 定义首页 Agent 对话工具的执行定义：工具说明（提供给模型）、执行函数（调用各业务模块导出的服务，返回给模型的结果与给用户看的摘要）以及 L2 工具登记待确认单前的预检（读取目标对象、给出风险提示）。风险分级、所属功能页与中文名称统一取自 shared 常量。
 */
import type { AssistantToolArgs, AssistantToolName } from '@knowframe/shared'

export interface HomeToolOutcome {
  /** 返回给模型的结果，由注册表裁剪后序列化 */
  result: unknown
  /** 给用户看的一句话结果摘要 */
  summary: string
  /** 查询或操作对象的 id（新建时为新对象的 id） */
  targetRefId?: string | null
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
  execute(args: AssistantToolArgs<N>): Promise<HomeToolOutcome>
  /** 只有 L2 工具需要：目标不存在或状态不允许时抛错，不登记待确认单 */
  preview?(args: AssistantToolArgs<N>): Promise<HomeToolPreview>
}

export type HomeToolMap = { [N in AssistantToolName]: HomeToolDefinition<N> }
