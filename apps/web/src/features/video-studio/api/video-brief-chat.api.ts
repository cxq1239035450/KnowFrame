/**
 * @file 对话创建脚本接口与 Query hooks
 * @description 新建脚本会话（作用范围 video_brief，要点存放在会话上）的新建、读取、发送消息（附带要点卡片的当前内容）、重新回答、保存卡片修改，以及任务创建后把会话转为该任务的创作助手会话。回答进行中时轮询会话详情，回答结束后要点以会话详情中的为准。
 */
import {
  type AssistantConversation,
  type AssistantConversationDetail,
  AssistantConversationDetailSchema,
  AssistantConversationScope,
  AssistantConversationSchema,
  type CreateVideoBriefConversationRequest,
  ErrorCode,
  type VideoBriefState,
} from '@knowframe/shared'
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query'
import { getUserTimeZone, hasPendingReply } from '@/components/assistant/assistant-tools'
import { ApiError, request } from '@/lib/request'

const POLL_INTERVAL_MS = 3_000

export const videoBriefChatKeys = {
  conversation: (id: string) => ['video-brief-chat', id] as const,
}

/** 会话已删除时不再重试，由调用方新建会话 */
export function isLostConversation(error: unknown): boolean {
  return error instanceof ApiError && error.errorCode === ErrorCode.NOT_FOUND
}

export function useVideoBriefConversation(
  id: string | undefined,
): UseQueryResult<AssistantConversationDetail> {
  return useQuery({
    queryKey: videoBriefChatKeys.conversation(id ?? ''),
    enabled: Boolean(id),
    queryFn: ({ signal }) =>
      request(`/assistant-conversations/${id}`, {
        schema: AssistantConversationDetailSchema,
        signal,
      }),
    retry: (count, error) => !isLostConversation(error) && count < 2,
    refetchInterval: ({ state }) =>
      hasPendingReply(state.data?.messages) ? POLL_INTERVAL_MS : false,
  })
}

export function useStartVideoBriefConversation(): UseMutationResult<
  AssistantConversationDetail,
  Error,
  CreateVideoBriefConversationRequest
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: body =>
      request('/assistant-conversations/scopes/video-briefs', {
        method: 'POST',
        body,
        schema: AssistantConversationDetailSchema,
      }),
    onSuccess: detail =>
      queryClient.setQueryData(videoBriefChatKeys.conversation(detail.id), detail),
  })
}

export function useSendVideoBriefMessage(): UseMutationResult<
  AssistantConversationDetail,
  Error,
  { conversationId: string; content: string; brief: VideoBriefState }
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ conversationId, content, brief }) =>
      request(`/assistant-conversations/${conversationId}/messages`, {
        method: 'POST',
        body: { content, timeZone: getUserTimeZone(), brief },
        schema: AssistantConversationDetailSchema,
      }),
    onSuccess: detail =>
      queryClient.setQueryData(videoBriefChatKeys.conversation(detail.id), detail),
  })
}

export function useRetryVideoBriefMessage(): UseMutationResult<
  AssistantConversationDetail,
  Error,
  string
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: messageId =>
      request(`/assistant-messages/${messageId}/retries`, {
        method: 'POST',
        schema: AssistantConversationDetailSchema,
      }),
    onSuccess: detail =>
      queryClient.setQueryData(videoBriefChatKeys.conversation(detail.id), detail),
  })
}

/** 只保存卡片修改，不触发回答；缓存中的要点由调用方按本地状态维护 */
export function useSaveVideoBrief(): UseMutationResult<
  AssistantConversation,
  Error,
  { conversationId: string; brief: VideoBriefState }
> {
  return useMutation({
    mutationFn: ({ conversationId, brief }) =>
      request(`/assistant-conversations/${conversationId}/brief`, {
        method: 'PUT',
        body: { brief },
        schema: AssistantConversationSchema,
      }),
  })
}

export function useConvertVideoBriefConversation(): UseMutationResult<
  AssistantConversation,
  Error,
  { conversationId: string; generationId: string }
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ conversationId, generationId }) =>
      request(`/assistant-conversations/${conversationId}/scope`, {
        method: 'PATCH',
        body: { scope: AssistantConversationScope.VIDEO_GENERATION, scopeId: generationId },
        schema: AssistantConversationSchema,
      }),
    onSuccess: conversation =>
      queryClient.removeQueries({ queryKey: videoBriefChatKeys.conversation(conversation.id) }),
  })
}
