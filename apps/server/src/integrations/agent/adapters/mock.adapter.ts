/**
 * @file Agent mock 适配器
 * @description 不调用外部服务，按固定流程（采集 → 检索 → 制作 → 审核）生成计划，用于本地开发与测试。
 */
import { TaskStepType, type TaskPlanStep } from '@knowframe/shared'
import type { AgentPort, DecomposeRequirementInput } from '../agent.port'

export class MockAgentAdapter implements AgentPort {
  async decomposeRequirement(input: DecomposeRequirementInput): Promise<TaskPlanStep[]> {
    const keywords = input.keywords.join('、')
    return [
      { type: TaskStepType.COLLECT, description: `采集与「${keywords}」相关的行业、竞品与参考内容` },
      { type: TaskStepType.RETRIEVE, description: '从知识库检索产品资料、可用素材与历史经验' },
      { type: TaskStepType.PRODUCE, description: `根据需求制作视频：${input.title}` },
      { type: TaskStepType.REVIEW, description: '汇总成片、评分与问题，提交人工审核' },
    ]
  }
}
