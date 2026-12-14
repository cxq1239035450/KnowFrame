/**
 * @file 参考图与首帧接口与 Query hooks
 * @description 封装生成任务下首帧图与参考图的查询、上传（首帧图再次上传会替换，参考图有数量上限）、改名与删除请求；变更成功后直接用返回的最新集合更新缓存。改名不影响生成，不计入锁定分镜编辑的素材变更。
 */
import {
  type VideoReferenceImageSet,
  VideoReferenceImageSetSchema,
  type VideoReferenceRole,
} from '@knowframe/shared'
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query'
import { request } from '@/lib/request'
import { buildReferenceUploadForm } from '../reference-images'
import { videoStudioKeys } from './video-studio.api'

export const referenceImageKeys = {
  set: (generationId: string) => ['video-reference-images', generationId] as const,
}

const path = (generationId: string): string => `/video-generations/${generationId}/reference-images`

export function useReferenceImages(
  generationId: string | undefined,
): UseQueryResult<VideoReferenceImageSet> {
  return useQuery({
    queryKey: referenceImageKeys.set(generationId ?? ''),
    queryFn: ({ signal }) =>
      request(path(generationId ?? ''), { schema: VideoReferenceImageSetSchema, signal }),
    enabled: Boolean(generationId),
  })
}

function useReferenceImageMutation<V>(
  send: (variables: V) => Promise<VideoReferenceImageSet>,
  mutationKey: readonly string[] = ['video-production-assets'],
): UseMutationResult<VideoReferenceImageSet, Error, V> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey,
    mutationFn: send,
    onSuccess: set => {
      void queryClient.invalidateQueries({ queryKey: videoStudioKeys.generationLists })
      queryClient.setQueryData(referenceImageKeys.set(set.generationId), set)
      return queryClient.invalidateQueries({
        queryKey: videoStudioKeys.generation(set.generationId),
      })
    },
  })
}

export interface UploadReferenceImageVariables {
  generationId: string
  role: VideoReferenceRole
  file: Blob
  name?: string
}

export function useUploadReferenceImage(): UseMutationResult<
  VideoReferenceImageSet,
  Error,
  UploadReferenceImageVariables
> {
  return useReferenceImageMutation(({ generationId, role, file, name }) =>
    request(path(generationId), {
      method: 'POST',
      body: buildReferenceUploadForm(file, role, name),
      schema: VideoReferenceImageSetSchema,
    }),
  )
}

export function useRenameReferenceImage(): UseMutationResult<
  VideoReferenceImageSet,
  Error,
  { generationId: string; imageId: string; name: string }
> {
  return useReferenceImageMutation(
    ({ generationId, imageId, name }) =>
      request(`${path(generationId)}/${imageId}`, {
        method: 'PATCH',
        body: { name },
        schema: VideoReferenceImageSetSchema,
      }),
    ['video-reference-image-name'],
  )
}

export function useDeleteReferenceImage(): UseMutationResult<
  VideoReferenceImageSet,
  Error,
  { generationId: string; imageId: string }
> {
  return useReferenceImageMutation(({ generationId, imageId }) =>
    request(`${path(generationId)}/${imageId}`, {
      method: 'DELETE',
      schema: VideoReferenceImageSetSchema,
    }),
  )
}
