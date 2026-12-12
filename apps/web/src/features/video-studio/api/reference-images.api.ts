/**
 * @file 参考图与首帧接口与 Query hooks
 * @description 封装生成任务下首帧图与参考图的查询、上传（首帧图再次上传会替换，参考图有数量上限）与删除请求；变更成功后直接用返回的最新集合更新缓存。
 */
import {
  type VideoReferenceImageSet,
  VideoReferenceImageSetSchema,
  type VideoReferenceRole,
} from '@knowframe/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { request } from '@/lib/request'
import { buildReferenceUploadForm } from '../reference-images'
import { videoStudioKeys } from './video-studio.api'

export const referenceImageKeys = {
  set: (generationId: string) => ['video-reference-images', generationId] as const,
}

const path = (generationId: string): string => `/video-generations/${generationId}/reference-images`

export function useReferenceImages(generationId: string | undefined) {
  return useQuery({
    queryKey: referenceImageKeys.set(generationId ?? ''),
    queryFn: ({ signal }) =>
      request(path(generationId ?? ''), { schema: VideoReferenceImageSetSchema, signal }),
    enabled: Boolean(generationId),
  })
}

function useReferenceImageMutation<V>(send: (variables: V) => Promise<VideoReferenceImageSet>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: send,
    onSuccess: set => {
      queryClient.setQueryData(referenceImageKeys.set(set.generationId), set)
      return queryClient.invalidateQueries({ queryKey: videoStudioKeys.generation(set.generationId) })
    },
  })
}

export function useUploadReferenceImage() {
  return useReferenceImageMutation(
    ({
      generationId,
      role,
      file,
    }: {
      generationId: string
      role: VideoReferenceRole
      file: Blob
    }) =>
      request(path(generationId), {
        method: 'POST',
        body: buildReferenceUploadForm(file, role),
        schema: VideoReferenceImageSetSchema,
      }),
  )
}

export function useDeleteReferenceImage() {
  return useReferenceImageMutation(
    ({ generationId, imageId }: { generationId: string; imageId: string }) =>
      request(`${path(generationId)}/${imageId}`, {
        method: 'DELETE',
        schema: VideoReferenceImageSetSchema,
      }),
  )
}
