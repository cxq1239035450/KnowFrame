/**
 * @file 产品三视图设定图接口与 Query hooks
 * @description 封装生成任务下产品三视图设定图（一张图包含正面、侧面、背面）的查询（生成中自动轮询）、生成 / 重新生成（附修改意见）、人工上传替换、切换历史版本与确认请求；生成结束或确认后刷新生成任务，使“生成视频”按钮的可用状态同步。
 */
import {
  type ConfirmProductViewsRequest,
  type GenerateProductViewsRequest,
  type ProductViewSet,
  ProductViewSetSchema,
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
import { shouldPollProductViews } from '../product-views'
import { videoStudioKeys } from './video-studio.api'

const POLL_INTERVAL_MS = 3_000

export const productViewKeys = {
  set: (generationId: string) => ['video-product-views', generationId] as const,
}

const path = (generationId: string): string => `/video-generations/${generationId}/product-views`

/** generationRunning：脚本仍在生成时也轮询，脚本完成后服务端会自动开始生成设定图 */
export function useProductViews(
  generationId: string | undefined,
  generationRunning: boolean,
): UseQueryResult<ProductViewSet> {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: productViewKeys.set(generationId ?? ''),
    queryFn: ({ signal }) =>
      request(path(generationId ?? ''), { schema: ProductViewSetSchema, signal }),
    enabled: Boolean(generationId),
    refetchInterval: ({ state }) =>
      shouldPollProductViews(state.data, generationRunning) ? POLL_INTERVAL_MS : false,
  })
  const running = query.data?.running
  const wasRunning = useRef(false)
  useEffect(() => {
    if (wasRunning.current && running === false && generationId) {
      void queryClient.invalidateQueries({ queryKey: videoStudioKeys.generation(generationId) })
    }
    wasRunning.current = running === true
  }, [running, queryClient, generationId])
  return query
}

function useProductViewMutation<V>(send: (variables: V) => Promise<ProductViewSet>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['video-production-assets'],
    mutationFn: send,
    onSuccess: set => {
      void queryClient.invalidateQueries({ queryKey: videoStudioKeys.generationLists })
      queryClient.setQueryData(productViewKeys.set(set.generationId), set)
      return queryClient.invalidateQueries({
        queryKey: videoStudioKeys.generation(set.generationId),
      })
    },
  })
}

export function useGenerateProductViews(): UseMutationResult<
  ProductViewSet,
  Error,
  { generationId: string; body: GenerateProductViewsRequest }
> {
  return useProductViewMutation(
    ({ generationId, body }: { generationId: string; body: GenerateProductViewsRequest }) =>
      request(path(generationId), { method: 'POST', body, schema: ProductViewSetSchema }),
  )
}

export function useUploadProductView(): UseMutationResult<
  ProductViewSet,
  Error,
  { generationId: string; form: FormData }
> {
  return useProductViewMutation(
    ({ generationId, form }: { generationId: string; form: FormData }) =>
      request(path(generationId), {
        method: 'PUT',
        body: form,
        schema: ProductViewSetSchema,
      }),
  )
}

export function useSelectProductView(): UseMutationResult<
  ProductViewSet,
  Error,
  { generationId: string; viewId: string }
> {
  return useProductViewMutation(
    ({ generationId, viewId }: { generationId: string; viewId: string }) =>
      request(`${path(generationId)}/selection`, {
        method: 'PUT',
        body: { viewId },
        schema: ProductViewSetSchema,
      }),
  )
}

export function useConfirmProductViews(): UseMutationResult<
  ProductViewSet,
  Error,
  { generationId: string } & ConfirmProductViewsRequest
> {
  return useProductViewMutation(
    ({ generationId, ...body }: { generationId: string } & ConfirmProductViewsRequest) =>
      request(`${path(generationId)}/confirmation`, {
        method: 'POST',
        body,
        schema: ProductViewSetSchema,
      }),
  )
}
