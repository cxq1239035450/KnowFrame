/**
 * @file 视频工作室的素材库接口与 Query hooks
 * @description 生成视频页使用素材库的请求：素材选择弹窗的图片列表（只列可用图片，打开时才查询）、成片配乐可选的背景音乐列表、从素材库添加首帧图或参考图、把参考图或三视图设定图存入素材库。与素材库页面共用素材缓存键，存入后素材库页面自动刷新；添加参考图后用返回的最新集合更新缓存。
 */
import {
  type Asset,
  type AttachAssetReferenceRequest,
  AssetKind,
  AssetPageSchema,
  AssetStatus,
  type PageResult,
  type SaveAssetResult,
  SaveAssetResultSchema,
  type SaveToAssetLibraryRequest,
  type VideoReferenceImageSet,
  VideoReferenceImageSetSchema,
} from '@knowframe/shared'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query'
import { type AssetListParams, assetKeys } from '@/lib/asset-library'
import { request } from '@/lib/request'
import { referenceImageKeys } from './reference-images.api'
import { videoStudioKeys } from './video-studio.api'

const generationPath = (generationId: string): string => `/video-generations/${generationId}`

export function usePickableAssets(
  params: Omit<AssetListParams, 'status' | 'kind'>,
  enabled: boolean,
): UseQueryResult<PageResult<Asset>> {
  const query = { ...params, kind: AssetKind.IMAGE, status: AssetStatus.ACTIVE }
  return useQuery({
    queryKey: assetKeys.list(query),
    queryFn: ({ signal }) => request('/assets', { query, schema: AssetPageSchema, signal }),
    enabled,
    placeholderData: keepPreviousData,
  })
}

/** 配乐只从可用的背景音乐中选；一页取满上限，曲目较多时按关键词在服务端筛选 */
export function useLibraryMusic(keyword: string): UseQueryResult<PageResult<Asset>> {
  const trimmed = keyword.trim()
  const query: AssetListParams = {
    page: 1,
    pageSize: 100,
    kind: AssetKind.AUDIO,
    status: AssetStatus.ACTIVE,
    ...(trimmed && { keyword: trimmed }),
  }
  return useQuery({
    queryKey: assetKeys.list(query),
    queryFn: ({ signal }) => request('/assets', { query, schema: AssetPageSchema, signal }),
    placeholderData: keepPreviousData,
  })
}

export function useAttachAssetReference(): UseMutationResult<
  VideoReferenceImageSet,
  Error,
  { generationId: string; body: AttachAssetReferenceRequest }
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: ['video-production-assets'],
    mutationFn: ({
      generationId,
      body,
    }: {
      generationId: string
      body: AttachAssetReferenceRequest
    }) =>
      request(`${generationPath(generationId)}/reference-images/from-asset`, {
        method: 'POST',
        body,
        schema: VideoReferenceImageSetSchema,
      }),
    onSuccess: set => {
      void queryClient.invalidateQueries({ queryKey: assetKeys.all })
      void queryClient.invalidateQueries({ queryKey: videoStudioKeys.generationLists })
      queryClient.setQueryData(referenceImageKeys.set(set.generationId), set)
      return queryClient.invalidateQueries({
        queryKey: videoStudioKeys.generation(set.generationId),
      })
    },
  })
}

/** 存入素材库不改变生成任务的素材，不计入锁定分镜编辑的素材变更 */
export function useSaveReferenceToLibrary(): UseMutationResult<
  SaveAssetResult,
  Error,
  { generationId: string; imageId: string; body: SaveToAssetLibraryRequest }
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      generationId,
      imageId,
      body,
    }: {
      generationId: string
      imageId: string
      body: SaveToAssetLibraryRequest
    }): Promise<SaveAssetResult> =>
      request(`${generationPath(generationId)}/reference-images/${imageId}/library`, {
        method: 'POST',
        body,
        schema: SaveAssetResultSchema,
      }),
    onSuccess: (_result, { generationId }) => {
      void queryClient.invalidateQueries({ queryKey: referenceImageKeys.set(generationId) })
      return queryClient.invalidateQueries({ queryKey: assetKeys.all })
    },
  })
}

export function useSaveProductViewToLibrary(): UseMutationResult<
  SaveAssetResult,
  Error,
  { generationId: string; viewId: string; body: SaveToAssetLibraryRequest }
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      generationId,
      viewId,
      body,
    }: {
      generationId: string
      viewId: string
      body: SaveToAssetLibraryRequest
    }): Promise<SaveAssetResult> =>
      request(`${generationPath(generationId)}/product-views/items/${viewId}/library`, {
        method: 'POST',
        body,
        schema: SaveAssetResultSchema,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: assetKeys.all }),
  })
}
