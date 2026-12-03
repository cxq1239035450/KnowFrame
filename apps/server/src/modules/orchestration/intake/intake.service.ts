/**
 * @file 需求接收服务
 * @description 调用 Agent 能力把需求拆解为执行计划。
 */
import { Inject, Injectable } from '@nestjs/common'
import type { CreateTaskInput, TaskPlanStep } from '@knowframe/shared'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'

@Injectable()
export class IntakeService {
  constructor(@Inject(AGENT_PORT) private readonly agent: AgentPort) {}

  plan(input: CreateTaskInput): Promise<TaskPlanStep[]> {
    return this.agent.decomposeRequirement(input)
  }
}
