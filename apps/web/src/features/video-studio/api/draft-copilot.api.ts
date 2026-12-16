/**
 * @file 创作助手接口与 Query hooks
 * @description 打开视频生成任务的创作助手会话（同一任务只有一个，首次打开时由后端创建，之后读取会话详情；会话被删除时重新打开）、发送消息、重新回答，以及记录用户对草稿修改提案的处理结果（草稿本身由视频草稿保存接口写入）。回答进行中时轮询会话详情。会话与消息接口和首页助手相同，只是会话绑定了任务。
 */
import {
  type AssistantConversationDetail,
  AssistantConversationDetailSchema,
  ErrorCode,
  type RecordAssistantProposalRequest,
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

export const draftCopilotKeys = {
  conversation: (generationId: string) => ['draft-copilot', generationId] as const,
}

const openConversation = (generationId: string, signal?: AbortSignal) =>
  request(`/assistant-conversations/scopes/video-generations/${generationId}`, {
    method: 'PUT',
    schema: AssistantConversationDetailSchema,
    signal,
  })

export function useDraftCopilotConversation(
  generationId: string,
  enabled: boolean,
): UseQueryResult<AssistantConversationDetail> {
  const queryClient = useQueryClient()
  const key = draftCopilotKeys.conversation(generationId)
  return useQuery({
    queryKey: key,
    enabled,
    queryFn: async ({ signal }) => {
      const cached = queryClient.getQueryData<AssistantConversationDetail>(key)
      if (!cached) return openConversation(generationId, signal)
      try {
        return await request(`/assistant-conversations/${cached.id}`, {
          schema: AssistantConversationDetailSchema,
          signal,
        })
      } catch (error) {
        if (error instanceof ApiError && error.errorCode === ErrorCode.NOT_FOUND) {
          return openConversation(generationId, signal)
        }
        throw error
      }
    },
    refetchInterval: ({ state }) =>
      hasPendingReply(state.data?.messages) ? POLL_INTERVAL_MS : false,
  })
}

export function useSendDraftCopilotMessage(
  generationId: string,
): UseMutationResult<
  AssistantConversationDetail,
  Error,
  { conversationId: string; content: string }
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ conversationId, content }) =>
      request(`/assistant-conversations/${conversationId}/messages`, {
        method: 'POST',
        body: { content, timeZone: getUserTimeZone() },
        schema: AssistantConversationDetailSchema,
      }),
    onSuccess: detail =>
      queryClient.setQueryData(draftCopilotKeys.conversation(generationId), detail),
  })
}

export function useRetryDraftCopilotMessage(
  generationId: string,
): UseMutationResult<AssistantConversationDetail, Error, string> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: messageId =>
      request(`/assistant-messages/${messageId}/retries`, {
        method: 'POST',
        schema: AssistantConversationDetailSchema,
      }),
    onSuccess: detail =>
      queryClient.setQueryData(draftCopilotKeys.conversation(generationId), detail),
  })
}
export function useRecordDraftProposal(
  generationId: string,
): UseMutationResult<
  AssistantConversationDetail,
  Error,
  { messageId: string; toolCallId: string; body: RecordAssistantProposalRequest }
> {
  const queryClient = useQueryClient()
  const key = draftCopilotKeys.conversation(generationId)
  return useMutation({
    mutationFn: ({ messageId, toolCallId, body }) =>
      request(`/assistant-messages/${messageId}/tool-calls/${toolCallId}/proposal`, {
        method: 'PATCH',
        body,
        schema: AssistantConversationDetailSchema,
      }),
    onSuccess: detail => queryClient.setQueryData(key, detail),
    onError: () => void queryClient.invalidateQueries({ queryKey: key }),
  })
}
