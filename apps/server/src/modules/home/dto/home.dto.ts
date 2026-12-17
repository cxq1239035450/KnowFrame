/**
 * @file 首页 DTO
 * @description 基于共享 schema 生成首页看板、后台任务动态与 Agent 对话接口（看板查询、任务动态、会话列表、会话详情、打开创作助手会话、新建脚本会话、保存脚本要点、会话转为任务会话、发送消息、记录建议操作执行状态、确认或取消待确认单、记录草稿修改提案的处理结果）的请求与响应 DTO，用于参数校验与 OpenAPI 文档。
 */
import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'
import {
  ASSISTANT_MAX_ACTIONS,
  AssistantConversationDetailSchema,
  AssistantConversationListQuerySchema,
  AssistantConversationSchema,
  ConfirmAssistantToolCallRequestSchema,
  ConvertAssistantConversationScopeRequestSchema,
  CreateVideoBriefConversationRequestSchema,
  DashboardQuerySchema,
  DashboardSchema,
  pageResultSchema,
  RecordAssistantActionExecutionRequestSchema,
  RecordAssistantProposalRequestSchema,
  SendAssistantMessageRequestSchema,
  TaskActivityFeedSchema,
  UpdateVideoBriefRequestSchema,
  VideoGenerationConversationParamSchema,
} from '@knowframe/shared'

export const AssistantActionParamSchema = z.object({
  id: z.uuid(),
  actionIndex: z.coerce
    .number()
    .int()
    .min(0)
    .max(ASSISTANT_MAX_ACTIONS - 1),
})

export const AssistantToolCallParamSchema = z.object({
  id: z.uuid(),
  toolCallId: z.string().min(1).max(120),
})

export class DashboardQueryDto extends createZodDto(DashboardQuerySchema) {}

export class DashboardDto extends createZodDto(DashboardSchema) {}

export class TaskActivityFeedDto extends createZodDto(TaskActivityFeedSchema) {}

export class AssistantConversationListQueryDto extends createZodDto(
  AssistantConversationListQuerySchema,
) {}

export class AssistantConversationPageDto extends createZodDto(
  pageResultSchema(AssistantConversationSchema),
) {}

export class AssistantConversationDetailDto extends createZodDto(
  AssistantConversationDetailSchema,
) {}

export class AssistantConversationDto extends createZodDto(AssistantConversationSchema) {}

export class CreateVideoBriefConversationRequestDto extends createZodDto(
  CreateVideoBriefConversationRequestSchema,
) {}

export class UpdateVideoBriefRequestDto extends createZodDto(UpdateVideoBriefRequestSchema) {}

export class ConvertAssistantConversationScopeRequestDto extends createZodDto(
  ConvertAssistantConversationScopeRequestSchema,
) {}

export class SendAssistantMessageRequestDto extends createZodDto(
  SendAssistantMessageRequestSchema,
) {}

export class VideoGenerationConversationParamDto extends createZodDto(
  VideoGenerationConversationParamSchema,
) {}

export class AssistantActionParamDto extends createZodDto(AssistantActionParamSchema) {}

export class AssistantToolCallParamDto extends createZodDto(AssistantToolCallParamSchema) {}

export class ConfirmAssistantToolCallRequestDto extends createZodDto(
  ConfirmAssistantToolCallRequestSchema,
) {}

export class RecordAssistantProposalRequestDto extends createZodDto(
  RecordAssistantProposalRequestSchema,
) {}

export class RecordAssistantActionExecutionRequestDto extends createZodDto(
  RecordAssistantActionExecutionRequestSchema,
) {}
