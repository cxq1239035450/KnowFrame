/**
 * @file Agent 能力接口
 * @description 定义需求拆解等 Agent 能力的接口与注入 token；业务模块只依赖此接口，具体实现（mock、Mastra 等）由 AgentModule 按配置注入。
 */
import type { TaskPlanStep } from '@knowframe/shared'

export const AGENT_PORT = Symbol('AGENT_PORT')

export interface DecomposeRequirementInput {
  title: string
  requirement: string
  keywords: string[]
}

export interface AgentPort {
  /** 把用户需求拆解为有序的执行计划 */
  decomposeRequirement(input: DecomposeRequirementInput): Promise<TaskPlanStep[]>
}
