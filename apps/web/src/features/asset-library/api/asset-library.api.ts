/**
 * @file 素材库接口与 Query hooks
 * @description 封装素材库的列表筛选（翻页时保留上一页数据）、上传图片、上传背景音乐与修改（含归档、恢复）请求；成功后刷新全部素材列表，视频工作室的素材选择弹窗与配乐选择共用同一组缓存键。
 */
import {
  type Asset,
  AssetPageSchema,
  AssetSchema,
  type SaveAssetResult,
  SaveAssetResultSchema,
  type UpdateAssetRequest,
} from '@knowframe/shared'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type AssetListParams, assetKeys } from '@/lib/asset-library'
import { request } from '@/lib/request'

export function useAssets(params: AssetListParams) {
  return useQuery({
    queryKey: assetKeys.list(params),
    queryFn: ({ signal }) =>
      request('/assets', { query: { ...params }, schema: AssetPageSchema, signal }),
    placeholderData: keepPreviousData,
  })
}

export function useUploadAsset() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (form: FormData): Promise<SaveAssetResult> =>
      request('/assets', { method: 'POST', body: form, schema: SaveAssetResultSchema }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: assetKeys.all }),
  })
}

export function useUploadAudioAsset() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (form: FormData): Promise<SaveAssetResult> =>
      request('/assets/audio', { method: 'POST', body: form, schema: SaveAssetResultSchema }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: assetKeys.all }),
  })
}

export function useUpdateAsset() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateAssetRequest }): Promise<Asset> =>
      request(`/assets/${id}`, { method: 'PATCH', body, schema: AssetSchema }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: assetKeys.all }),
  })
}
