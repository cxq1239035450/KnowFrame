/**
 * @file Agent 记录查询模块
 * @description 仅在 API 进程注册只读查询，写入能力由 API 与 worker 共享的基础设施提供。
 */
import { Module } from '@nestjs/common'
import { AgentCallController } from './agent-call.controller'
import { AgentCallService } from './agent-call.service'

@Module({ controllers: [AgentCallController], providers: [AgentCallService] })
export class AgentTraceModule {}
