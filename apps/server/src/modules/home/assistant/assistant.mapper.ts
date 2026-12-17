/**
 * @file 首页助手映射
 * @description 把会话与消息实体显式映射为共享包中的 AssistantConversation / AssistantMessage（含工具调用轨迹；只有新建脚本会话返回脚本要点，存储内容不合法时按空要点返回），以及把工具调用记录转换为 jsonb 存储类型；回答是否仍在队列中执行由调用方查询队列后传入。
 */
import {
  type AssistantConversation,
  type AssistantConversationDetail,
  AssistantConversationScope,
  type AssistantMessage,
  type AssistantToolCall,
  EMPTY_VIDEO_BRIEF_STATE,
  type VideoBriefState,
  VideoBriefStateSchema,
} from '@knowframe/shared'
import type { AssistantConversationEntity } from '../entities/assistant-conversation.entity'
import type {
  AssistantMessageEntity,
  StoredAssistantToolCall,
} from '../entities/assistant-message.entity'

/** 工具参数都经过 Zod 校验，只含 JSON 值，可以直接写入 jsonb */
export function toStoredToolCalls(calls: readonly AssistantToolCall[]): StoredAssistantToolCall[] {
  return calls as StoredAssistantToolCall[]
}

export interface MessageRuntime {
  running: boolean
  interrupted: boolean
}

export const IDLE_RUNTIME: MessageRuntime = { running: false, interrupted: false }

export function toAssistantMessageView(
  entity: AssistantMessageEntity,
  runtime: MessageRuntime,
): AssistantMessage {
  return {
    id: entity.id,
    conversationId: entity.conversationId,
    role: entity.role,
    content: entity.content,
    status: entity.status,
    error: entity.error,
    engine: entity.engine,
    actions: entity.actions,
    toolCalls: entity.toolCalls ?? [],
    running: runtime.running,
    interrupted: runtime.interrupted,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  }
}

/** 存储的要点不合法（如旧数据或枚举已调整）时按空要点处理，不让整个会话打不开 */
export function parseVideoBrief(value: unknown): VideoBriefState {
  const parsed = VideoBriefStateSchema.safeParse(value)
  return parsed.success ? parsed.data : EMPTY_VIDEO_BRIEF_STATE
}

export function toAssistantConversationView(
  entity: AssistantConversationEntity,
): AssistantConversation {
  return {
    id: entity.id,
    title: entity.title,
    scope: entity.scopeKind,
    scopeId: entity.scopeId,
    brief:
      entity.scopeKind === AssistantConversationScope.VIDEO_BRIEF
        ? parseVideoBrief(entity.brief)
        : null,
    lastMessageAt: entity.lastMessageAt.toISOString(),
    createdAt: entity.createdAt.toISOString(),
  }
}

export function toAssistantConversationDetail(
  entity: AssistantConversationEntity,
  messages: AssistantMessage[],
): AssistantConversationDetail {
  return { ...toAssistantConversationView(entity), messages }
}
