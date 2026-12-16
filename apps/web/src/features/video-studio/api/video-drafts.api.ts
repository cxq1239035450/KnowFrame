/**
 * @file 视频草稿接口与 Query hooks
 * @description 手动保存生成任务草稿，查询历史版本列表与详情，恢复历史版本。保存与恢复成功后用返回的任务更新详情缓存并刷新历史列表；失败时重新读取任务，便于处理草稿版本冲突。
 */
import {
  pageResultSchema,
  type PageResult,
  type RestoreVideoDraftRequest,
  type SaveVideoDraftRequest,
  type VideoDraftRevision,
  type VideoDraftRevisionDetail,
  VideoDraftRevisionDetailSchema,
  VideoDraftRevisionSchema,
  type VideoGeneration,
  VideoGenerationSchema,
} from '@knowframe/shared'
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query'
import { request } from '@/lib/request'
import { videoStudioKeys } from './video-studio.api'

const RevisionPageSchema = pageResultSchema(VideoDraftRevisionSchema)
/** 服务端只保留最近 50 个版本，一页读完 */
const REVISION_QUERY = { page: 1, pageSize: 50 }

export const videoDraftKeys = {
  revisions: (id: string) => ['video-draft-revisions', id] as const,
  revision: (id: string, revision: number) =>
    [...videoDraftKeys.revisions(id), 'detail', revision] as const,
}

function settle(queryClient: QueryClient, id: string, generation?: VideoGeneration): void {
  if (generation) queryClient.setQueryData(videoStudioKeys.generation(id), generation)
  else void queryClient.invalidateQueries({ queryKey: videoStudioKeys.generation(id) })
  void queryClient.invalidateQueries({ queryKey: videoStudioKeys.generationLists })
  void queryClient.invalidateQueries({ queryKey: videoDraftKeys.revisions(id) })
}

export function useVideoDraftRevisions(
  id: string,
  enabled: boolean,
): UseQueryResult<PageResult<VideoDraftRevision>> {
  return useQuery({
    queryKey: [...videoDraftKeys.revisions(id), 'list'],
    enabled,
    queryFn: ({ signal }) =>
      request(`/video-generations/${id}/draft-revisions`, {
        query: { ...REVISION_QUERY },
        schema: RevisionPageSchema,
        signal,
      }),
  })
}

export function useVideoDraftRevision(
  id: string,
  revision: number | undefined,
): UseQueryResult<VideoDraftRevisionDetail> {
  return useQuery({
    queryKey: videoDraftKeys.revision(id, revision ?? -1),
    enabled: revision !== undefined,
    queryFn: ({ signal }) =>
      request(`/video-generations/${id}/draft-revisions/${revision}`, {
        schema: VideoDraftRevisionDetailSchema,
        signal,
      }),
    staleTime: Infinity,
  })
}

export function useSaveVideoDraft(): UseMutationResult<
  VideoGeneration,
  Error,
  { id: string; body: SaveVideoDraftRequest }
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }) =>
      request(`/video-generations/${id}/draft`, {
        method: 'PUT',
        body,
        schema: VideoGenerationSchema,
      }),
    onSuccess: generation => settle(queryClient, generation.id, generation),
    onError: (_, { id }) => settle(queryClient, id),
  })
}

export function useRestoreVideoDraft(): UseMutationResult<
  VideoGeneration,
  Error,
  { id: string; revision: number; body: RestoreVideoDraftRequest }
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, revision, body }) =>
      request(`/video-generations/${id}/draft-revisions/${revision}/restorations`, {
        method: 'POST',
        body,
        schema: VideoGenerationSchema,
      }),
    onSuccess: generation => settle(queryClient, generation.id, generation),
    onError: (_, { id }) => settle(queryClient, id),
  })
}
