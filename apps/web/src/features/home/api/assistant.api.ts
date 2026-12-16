/**
 * @file 首页助手接口与 Query hooks
 * @description 封装 Agent 对话的会话列表、会话详情、新建会话、发送消息、重新回答、删除会话，确认执行或取消 L2 待确认单，以及旧消息中分级建议操作的确认执行与执行状态回写；回答进行中、或等待脚本写完后的系统跟进（渲染待确认单）时轮询会话详情，操作执行后自动刷新首页看板。
 */
import {
  AssistantActionExecutionStatus,
  AssistantActionType,
  type AssistantConversationDetail,
  AssistantConversationDetailSchema,
  AssistantConversationSchema,
  type AssistantToolDecision,
  type ExecutableAssistantAction,
  IntelCollectionSchema,
  KnowledgeCandidateSchema,
  pageResultSchema,
  VideoGenerationSchema,
} from '@knowframe/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { z } from 'zod'
import { getErrorMessage, request } from '@/lib/request'
import {
  getUserTimeZone,
  hasExecutingTicket,
  hasPendingReply,
  isAwaitingScriptFollowUp,
} from '@/components/assistant/assistant-tools'

const POLL_INTERVAL_MS = 3_000
/** 等待脚本写完后的系统跟进（几分钟级），放慢轮询 */
const FOLLOW_UP_POLL_INTERVAL_MS = 5_000
const LIST_PAGE_SIZE = 50
const EXECUTION_SUMMARY_LIMIT = 200

const ConversationPageSchema = pageResultSchema(AssistantConversationSchema)

const conversationKeys = {
  all: ['assistant-conversations'] as const,
  lists: ['assistant-conversations', 'list'] as const,
  detail: (id: string) => [...conversationKeys.all, 'detail', id] as const,
}

export interface ConfirmAssistantToolCallInput {
  conversationId: string
  messageId: string
  toolCallId: string
  decision: AssistantToolDecision
}

export interface ExecuteAssistantActionInput {
  conversationId: string
  messageId: string
  actionIndex: number
  action: ExecutableAssistantAction
}

/** 按建议操作类型调用对应业务模块的 REST API，返回可持久化的执行摘要 */
async function invokeModuleAction(action: ExecutableAssistantAction): Promise<string> {
  switch (action.type) {
    case AssistantActionType.COLLECT_NEWS: {
      const created = await request('/intel-collections', {
        method: 'POST',
        body: {
          topicId: action.topicId,
          keywords: action.keywords,
          market: action.market,
          language: action.language,
        },
        schema: IntelCollectionSchema,
      })
      return `已创建热点资讯采集批次（#${created.id.slice(0, 8)}）`
    }
    case AssistantActionType.COLLECT_SOCIAL: {
      const created = await request('/intel-collections/social-videos', {
        method: 'POST',
        body: {
          topicId: action.topicId,
          keywords: action.keywords,
          hashtags: action.hashtags,
          placements: action.placements,
          market: action.market,
          language: action.language,
        },
        schema: IntelCollectionSchema,
      })
      return `已创建四平台爆款采集批次（#${created.id.slice(0, 8)}）`
    }
    case AssistantActionType.RETRY_COLLECTION_REVIEW: {
      const updated = await request(`/intel-collections/${action.collectionId}/reviews`, {
        method: 'POST',
        schema: IntelCollectionSchema,
      })
      return `已重新提交批次 Bot 校验（#${updated.id.slice(0, 8)}）`
    }
    case AssistantActionType.DECIDE_CANDIDATE: {
      const decided = await request(`/knowledge-candidates/${action.candidateId}/decision`, {
        method: 'POST',
        body: {
          decision: action.decision,
          note: '经首页助手双审一致性核验后确认执行',
        },
        schema: KnowledgeCandidateSchema,
      })
      return decided.decision?.decision === 'approve'
        ? '已审批通过并写入知识库'
        : '已审批驳回该入库候选'
    }
    case AssistantActionType.DRAFT_VIDEO_SCRIPT: {
      const form = new FormData()
      form.set('inputText', action.inputText)
      form.set('placement', action.placement)
      form.set('market', action.market)
      form.set('outputLanguage', action.outputLanguage)
      form.set('durationSec', String(action.durationSec))
      form.set('aspectRatio', action.aspectRatio)
      if (action.topicId) form.set('topicId', action.topicId)
      const created = await request('/video-generations', {
        method: 'POST',
        body: form,
        schema: VideoGenerationSchema,
      })
      return `已创建短视频脚本草稿任务（#${created.id.slice(0, 8)}）`
    }
  }
}

/** 最近的会话，按最近一条消息的时间倒序 */
export function useAssistantConversations() {
  return useQuery({
    queryKey: conversationKeys.lists,
    queryFn: ({ signal }) =>
      request('/assistant-conversations', {
        query: { page: 1, pageSize: LIST_PAGE_SIZE },
        schema: ConversationPageSchema,
        signal,
      }),
  })
}

export function useAssistantConversation(id: string | undefined) {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: conversationKeys.detail(id ?? ''),
    queryFn: ({ signal }) =>
      request(`/assistant-conversations/${id}`, {
        schema: AssistantConversationDetailSchema,
        signal,
      }),
    enabled: Boolean(id),
    refetchInterval: ({ state }) => {
      const messages = state.data?.messages
      if (hasPendingReply(messages) || hasExecutingTicket(messages)) return POLL_INTERVAL_MS
      return isAwaitingScriptFollowUp(messages) ? FOLLOW_UP_POLL_INTERVAL_MS : false
    },
  })
  const pending = query.data
    ? hasPendingReply(query.data.messages) || isAwaitingScriptFollowUp(query.data.messages)
    : undefined
  const wasPending = useRef(false)
  useEffect(() => {
    if (wasPending.current && pending === false) {
      void queryClient.invalidateQueries({ queryKey: conversationKeys.lists })
    }
    wasPending.current = pending === true
  }, [pending, queryClient])
  return query
}

function useDetailMutation<T>(send: (input: T) => Promise<AssistantConversationDetail>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: send,
    onSuccess: detail => {
      queryClient.setQueryData(conversationKeys.detail(detail.id), detail)
      void queryClient.invalidateQueries({ queryKey: conversationKeys.lists })
    },
  })
}

export function useCreateAssistantConversation() {
  return useDetailMutation((content: string) =>
    request('/assistant-conversations', {
      method: 'POST',
      body: { content, timeZone: getUserTimeZone() },
      schema: AssistantConversationDetailSchema,
    }),
  )
}

export function useSendAssistantMessage() {
  return useDetailMutation(
    ({ conversationId, content }: { conversationId: string; content: string }) =>
      request(`/assistant-conversations/${conversationId}/messages`, {
        method: 'POST',
        body: { content, timeZone: getUserTimeZone() },
        schema: AssistantConversationDetailSchema,
      }),
  )
}

export function useRetryAssistantMessage() {
  return useDetailMutation((messageId: string) =>
    request(`/assistant-messages/${messageId}/retries`, {
      method: 'POST',
      schema: AssistantConversationDetailSchema,
    }),
  )
}

/** 确认执行或取消一张 L2 待确认单；是否执行由后端原子判定，失败（如已被其他页面处理）时重新拉取会话 */
export function useConfirmAssistantToolCall() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ messageId, toolCallId, decision }: ConfirmAssistantToolCallInput) =>
      request(
        `/assistant-messages/${messageId}/tool-calls/${encodeURIComponent(toolCallId)}/confirm`,
        {
          method: 'POST',
          body: { decision },
          schema: AssistantConversationDetailSchema,
        },
      ),
    onSuccess: detail => {
      queryClient.setQueryData(conversationKeys.detail(detail.id), detail)
      void queryClient.invalidateQueries({ queryKey: conversationKeys.lists })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (_, input) => {
      void queryClient.invalidateQueries({
        queryKey: conversationKeys.detail(input.conversationId),
      })
    },
  })
}

/** 旧消息的建议操作卡片：用户点击确认执行后先调用对应业务模块接口，再将执行结果持久化到该消息并刷新看板 */
export function useExecuteAssistantAction() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: ExecuteAssistantActionInput) => {
      const recordPath = `/assistant-messages/${input.messageId}/actions/${input.actionIndex}`
      try {
        const summary = await invokeModuleAction(input.action)
        const detail = await request(recordPath, {
          method: 'PATCH',
          body: {
            status: AssistantActionExecutionStatus.SUCCEEDED,
            resultSummary: summary.slice(0, EXECUTION_SUMMARY_LIMIT),
          },
          schema: AssistantConversationDetailSchema,
        })
        return { detail, summary }
      } catch (error) {
        const failureSummary = getErrorMessage(error).slice(0, EXECUTION_SUMMARY_LIMIT)
        const updated = await request(recordPath, {
          method: 'PATCH',
          body: {
            status: AssistantActionExecutionStatus.FAILED,
            resultSummary: failureSummary,
          },
          schema: AssistantConversationDetailSchema,
        }).catch(() => null)
        if (updated) {
          queryClient.setQueryData(conversationKeys.detail(updated.id), updated)
        }
        throw error
      }
    },
    onSuccess: ({ detail }) => {
      queryClient.setQueryData(conversationKeys.detail(detail.id), detail)
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
}

export function useDeleteAssistantConversation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      request(`/assistant-conversations/${id}`, { method: 'DELETE', schema: z.null() }),
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: conversationKeys.detail(id) })
      void queryClient.invalidateQueries({ queryKey: conversationKeys.lists })
    },
  })
}
