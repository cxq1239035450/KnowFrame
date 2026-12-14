/**
 * @file 素材拓展接口与 Query hooks
 * @description 封装生成任务下素材拓展需求清单的查询（Agent 分析中或有项、版本排队、生成时每 3 秒轮询）、请 Agent 分析、保存待确认需求、确认生成、删除一项，以及继续优化、采用版本与删除版本；变更成功后直接用返回的最新清单更新缓存。有项生成完成或采用了其他版本时刷新参考图与生成任务，使 AI 参考图、分镜绑定与审核状态同步显示。
 */
import {
  type GenerateVideoMaterialNeedsRequest,
  type ProposeVideoMaterialNeedsRequest,
  type RefineVideoMaterialNeedRequest,
  type SaveVideoMaterialNeedsRequest,
  type VideoMaterialNeedSet,
  VideoMaterialNeedSetSchema,
} from '@knowframe/shared'
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { request } from '@/lib/request'
import { newlyCompleted, shouldPollMaterialNeeds } from '../material-needs'
import { referenceImageKeys } from './reference-images.api'
import { videoStudioKeys } from './video-studio.api'

const POLL_INTERVAL_MS = 3_000

export const materialNeedKeys = {
  set: (generationId: string) => ['video-material-needs', generationId] as const,
}

const path = (generationId: string): string => `/video-generations/${generationId}/material-needs`

export function useMaterialNeeds(
  generationId: string | undefined,
): UseQueryResult<VideoMaterialNeedSet> {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: materialNeedKeys.set(generationId ?? ''),
    queryFn: ({ signal }) =>
      request(path(generationId ?? ''), { schema: VideoMaterialNeedSetSchema, signal }),
    enabled: Boolean(generationId),
    refetchInterval: ({ state }) =>
      shouldPollMaterialNeeds(state.data) ? POLL_INTERVAL_MS : false,
  })
  const previous = useRef<VideoMaterialNeedSet | undefined>(undefined)
  useEffect(() => {
    const next = query.data
    if (generationId && newlyCompleted(previous.current, next).length > 0) {
      void queryClient.invalidateQueries({ queryKey: referenceImageKeys.set(generationId) })
      void queryClient.invalidateQueries({ queryKey: videoStudioKeys.generation(generationId) })
    }
    previous.current = next
  }, [query.data, queryClient, generationId])
  return query
}

function useMaterialNeedMutation<V>(
  send: (variables: V) => Promise<VideoMaterialNeedSet>,
): UseMutationResult<VideoMaterialNeedSet, Error, V> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: send,
    onSuccess: set => queryClient.setQueryData(materialNeedKeys.set(set.generationId), set),
  })
}

export function useProposeMaterialNeeds(): UseMutationResult<
  VideoMaterialNeedSet,
  Error,
  { generationId: string; body: ProposeVideoMaterialNeedsRequest }
> {
  return useMaterialNeedMutation(({ generationId, body }) =>
    request(`${path(generationId)}/proposals`, {
      method: 'POST',
      body,
      schema: VideoMaterialNeedSetSchema,
    }),
  )
}

export function useSaveMaterialNeeds(): UseMutationResult<
  VideoMaterialNeedSet,
  Error,
  { generationId: string; body: SaveVideoMaterialNeedsRequest }
> {
  return useMaterialNeedMutation(({ generationId, body }) =>
    request(path(generationId), { method: 'PUT', body, schema: VideoMaterialNeedSetSchema }),
  )
}

export function useGenerateMaterialNeeds(): UseMutationResult<
  VideoMaterialNeedSet,
  Error,
  { generationId: string; body: GenerateVideoMaterialNeedsRequest }
> {
  return useMaterialNeedMutation(({ generationId, body }) =>
    request(`${path(generationId)}/generation`, {
      method: 'POST',
      body,
      schema: VideoMaterialNeedSetSchema,
    }),
  )
}

export function useRefineMaterialNeed(): UseMutationResult<
  VideoMaterialNeedSet,
  Error,
  { generationId: string; needId: string; body: RefineVideoMaterialNeedRequest }
> {
  return useMaterialNeedMutation(({ generationId, needId, body }) =>
    request(`${path(generationId)}/${needId}/refinements`, {
      method: 'POST',
      body,
      schema: VideoMaterialNeedSetSchema,
    }),
  )
}

/** 采用后参考图内容变化，刷新参考图与生成任务，使分镜素材与审核状态同步 */
export function useAdoptMaterialVersion(): UseMutationResult<
  VideoMaterialNeedSet,
  Error,
  { generationId: string; needId: string; versionId: string }
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ generationId, needId, versionId }) =>
      request(`${path(generationId)}/${needId}/versions/${versionId}/adoption`, {
        method: 'POST',
        schema: VideoMaterialNeedSetSchema,
      }),
    onSuccess: set => {
      queryClient.setQueryData(materialNeedKeys.set(set.generationId), set)
      void queryClient.invalidateQueries({ queryKey: referenceImageKeys.set(set.generationId) })
      void queryClient.invalidateQueries({ queryKey: videoStudioKeys.generation(set.generationId) })
    },
  })
}

export function useDeleteMaterialVersion(): UseMutationResult<
  VideoMaterialNeedSet,
  Error,
  { generationId: string; needId: string; versionId: string }
> {
  return useMaterialNeedMutation(({ generationId, needId, versionId }) =>
    request(`${path(generationId)}/${needId}/versions/${versionId}`, {
      method: 'DELETE',
      schema: VideoMaterialNeedSetSchema,
    }),
  )
}

export function useDeleteMaterialNeed(): UseMutationResult<
  VideoMaterialNeedSet,
  Error,
  { generationId: string; needId: string }
> {
  return useMaterialNeedMutation(({ generationId, needId }) =>
    request(`${path(generationId)}/${needId}`, {
      method: 'DELETE',
      schema: VideoMaterialNeedSetSchema,
    }),
  )
}
