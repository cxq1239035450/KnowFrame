/**
 * @file 视频创作接口与 Query hooks
 * @description 封装工作室的生成任务、生成前审核与预检、审核建议处理标记（乐观更新，失败回滚）、定向优化、剪辑合成与成片管理请求，任务执行中自动轮询并刷新相关缓存。
 */
import {
  type IntelTopic,
  IntelTopicSchema,
  type PageResult,
  pageResultSchema,
  type ProductionCheckRequest,
  type ProductionCheckResult,
  ProductionCheckResultSchema,
  type RegenerateVideoScriptRequest,
  type ProductionReviewRequest,
  type VideoRevisionRequest,
  type ComposeVideoRequest,
  type RenderVideoRequest,
  type UpdateVideoPublishCopyRequest,
  type UpdateVideoReviewSuggestions,
  type UploadVideoRenderResult,
  UploadVideoRenderResultSchema,
  type VideoClip,
  type VideoClipPlan,
  type VideoGeneration,
  VideoGenerationSchema,
  type VideoGenerationListQuery,
  VideoClipListSchema,
  VideoClipPlanSchema,
  type VideoRender,
  VideoRenderSchema,
  type VideoReviewSuggestionStates,
  VideoReviewSuggestionStatesSchema,
  type VideoStudioMeta,
  VideoStudioMetaSchema,
} from '@knowframe/shared'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query'
import { useCallback, useEffect, useRef } from 'react'
import { request } from '@/lib/request'
import type { PublishingTab } from '../hooks/usePublishingParams'
import { videoPublicationKeys } from './video-publication.api'
import { shouldPollGeneration } from '../generation-status'

const POLL_INTERVAL_MS = 3_000

const GenerationPageSchema = pageResultSchema(VideoGenerationSchema)
const RenderPageSchema = pageResultSchema(VideoRenderSchema)
const TopicPageSchema = pageResultSchema(IntelTopicSchema)

/** 接口单页上限；行业采集配置通常远少于这个数量，下拉一次读取 */
const TOPIC_QUERY: PageQuery = { page: 1, pageSize: 100 }

export interface PageQuery {
  page: number
  pageSize: number
}

export const videoStudioKeys = {
  meta: ['video-studio', 'meta'] as const,
  generations: ['video-generations'] as const,
  generationLists: ['video-generations', 'list'] as const,
  generationList: (query: VideoGenerationListQuery) =>
    [...videoStudioKeys.generationLists, query] as const,
  generation: (id: string) => [...videoStudioKeys.generations, 'detail', id] as const,
  renders: ['video-renders'] as const,
  renderList: (query: PageQuery) => [...videoStudioKeys.renders, 'list', query] as const,
  /** 与情报中心的行业采集配置列表共用缓存键，任一处修改配置后都会刷新 */
  topics: ['intel-topics', 'list', TOPIC_QUERY] as const,
}

/** 行业下拉：全部行业采集配置（含停用的，旧配置下审批过的画像与规律仍可使用） */
export function useIndustryTopics(): UseQueryResult<PageResult<IntelTopic>> {
  return useQuery({
    queryKey: videoStudioKeys.topics,
    queryFn: ({ signal }) =>
      request('/intel-topics', { query: { ...TOPIC_QUERY }, schema: TopicPageSchema, signal }),
  })
}

export function useVideoClips(
  id: string,
  running: boolean,
  attempt: number,
): UseQueryResult<VideoClip[]> {
  return useQuery({
    queryKey: ['video-clips', id, attempt],
    queryFn: ({ signal }) =>
      request(`/video-generations/${id}/clips`, { schema: VideoClipListSchema, signal }),
    refetchInterval: running ? POLL_INTERVAL_MS : false,
  })
}

export function useVideoStudioMeta(): UseQueryResult<VideoStudioMeta> {
  return useQuery({
    queryKey: videoStudioKeys.meta,
    queryFn: ({ signal }) =>
      request('/video-studio/meta', { schema: VideoStudioMetaSchema, signal }),
    staleTime: Infinity,
  })
}

export function useVideoGenerations(
  query: VideoGenerationListQuery,
  enabled = true,
): UseQueryResult<PageResult<VideoGeneration>> {
  return useQuery({
    queryKey: videoStudioKeys.generationList(query),
    enabled,
    queryFn: ({ signal }) =>
      request('/video-generations', { query: { ...query }, schema: GenerationPageSchema, signal }),
    refetchInterval: ({ state }) =>
      state.data?.items.some(shouldPollGeneration) ? POLL_INTERVAL_MS : false,
  })
}

/** 执行结束（running 由 true 变 false）时刷新生成记录与成片列表 */
export function useVideoGeneration(id: string | undefined): UseQueryResult<VideoGeneration> {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: videoStudioKeys.generation(id ?? ''),
    queryFn: ({ signal }) =>
      request(`/video-generations/${id}`, { schema: VideoGenerationSchema, signal }),
    enabled: Boolean(id),
    refetchInterval: ({ state }) =>
      state.data && shouldPollGeneration(state.data) ? POLL_INTERVAL_MS : false,
  })
  const running = query.data && shouldPollGeneration(query.data)
  const wasRunning = useRef(false)
  useEffect(() => {
    if (wasRunning.current && running === false) {
      void queryClient.invalidateQueries({ queryKey: videoStudioKeys.generationLists })
      void queryClient.invalidateQueries({ queryKey: videoStudioKeys.renders })
      void queryClient.invalidateQueries({ queryKey: ['video-clips', id] })
    }
    wasRunning.current = running === true
  }, [running, queryClient, id])
  return query
}

function useGenerationStepMutation<T>(
  path: 'script' | 'revisions' | 'clip-runs' | 'compositions' | 'production-reviews',
): UseMutationResult<VideoGeneration, Error, { id: string; body: T }> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: T }) =>
      request(`/video-generations/${id}/${path}`, {
        method: 'POST',
        body,
        schema: VideoGenerationSchema,
      }),
    onError: (_, { id }) => {
      void queryClient.invalidateQueries({ queryKey: videoStudioKeys.generationLists })
      // 保存草稿与投递审核任务分两步执行，下发失败也要读取最新版本以便重试。
      void queryClient.invalidateQueries({ queryKey: videoStudioKeys.generation(id) })
    },
    onSuccess: generation => {
      queryClient.setQueryData(videoStudioKeys.generation(generation.id), generation)
      void queryClient.invalidateQueries({ queryKey: videoStudioKeys.generationLists })
    },
  })
}

export function useCreateVideoGeneration(): UseMutationResult<VideoGeneration, Error, FormData> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (form: FormData) =>
      request('/video-generations', { method: 'POST', body: form, schema: VideoGenerationSchema }),
    onSuccess: generation => {
      queryClient.setQueryData(videoStudioKeys.generation(generation.id), generation)
      void queryClient.invalidateQueries({ queryKey: videoStudioKeys.generationLists })
    },
  })
}

export function useRegenerateVideoScript(): UseMutationResult<
  VideoGeneration,
  Error,
  { id: string; body: RegenerateVideoScriptRequest }
> {
  return useGenerationStepMutation<RegenerateVideoScriptRequest>('script')
}

export function useProductionReview(): UseMutationResult<
  VideoGeneration,
  Error,
  { id: string; body: ProductionReviewRequest }
> {
  return useGenerationStepMutation<ProductionReviewRequest>('production-reviews')
}

export function useVideoRevision(): UseMutationResult<
  VideoGeneration,
  Error,
  { id: string; body: VideoRevisionRequest }
> {
  return useGenerationStepMutation<VideoRevisionRequest>('revisions')
}

export function useComposeVideo(): UseMutationResult<
  VideoGeneration,
  Error,
  { id: string; body: ComposeVideoRequest }
> {
  return useGenerationStepMutation<ComposeVideoRequest>('compositions')
}

/** 同一份审核内容只在确认弹窗内进行预估，不缓存上次的收费计划。 */
export function useClipPlan(id: string, body: RenderVideoRequest): UseQueryResult<VideoClipPlan> {
  return useQuery({
    queryKey: ['video-clip-plan', id, body],
    queryFn: ({ signal }) =>
      request(`/video-generations/${id}/clip-preview`, {
        method: 'POST',
        body,
        schema: VideoClipPlanSchema,
        signal,
      }),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
}

/**
 * 按页面当前草稿做生成前预检（不保存、不送审）。refreshKey 随任务更新变化，
 * 使参考图等不在草稿里的改动也会重新预检。
 */
export function useProductionCheck(
  id: string,
  body: ProductionCheckRequest | undefined,
  refreshKey?: string,
): UseQueryResult<ProductionCheckResult> {
  return useQuery({
    queryKey: ['video-production-check', id, refreshKey, body],
    queryFn: ({ signal }) =>
      request(`/video-generations/${id}/production-checks`, {
        method: 'POST',
        body,
        schema: ProductionCheckResultSchema,
        signal,
      }),
    enabled: Boolean(body),
    retry: false,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  })
}

export function useGenerateClips(): UseMutationResult<
  VideoGeneration,
  Error,
  { id: string; body: RenderVideoRequest }
> {
  return useGenerationStepMutation<RenderVideoRequest>('clip-runs')
}

export function useUpdatePublishCopy(): UseMutationResult<
  VideoGeneration,
  Error,
  { id: string; body: UpdateVideoPublishCopyRequest }
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateVideoPublishCopyRequest }) =>
      request(`/video-generations/${id}/publish-copy`, {
        method: 'PATCH',
        body,
        schema: VideoGenerationSchema,
      }),
    onSuccess: generation => {
      queryClient.setQueryData(videoStudioKeys.generation(generation.id), generation)
    },
  })
}

interface ReviewSuggestionsContext {
  previous: VideoGeneration | undefined
}

/** 先写入详情缓存让各处立即显示新状态，保存失败时恢复并重新读取 */
export function useUpdateReviewSuggestions(): UseMutationResult<
  VideoReviewSuggestionStates,
  Error,
  { id: string; body: UpdateVideoReviewSuggestions },
  ReviewSuggestionsContext
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateVideoReviewSuggestions }) =>
      request(`/video-generations/${id}/review-suggestions`, {
        method: 'PUT',
        body,
        schema: VideoReviewSuggestionStatesSchema,
      }),
    onMutate: async ({ id, body }) => {
      const key = videoStudioKeys.generation(id)
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<VideoGeneration>(key)
      if (previous) queryClient.setQueryData(key, { ...previous, scriptReviewSuggestions: body })
      return { previous }
    },
    onError: (_, { id }, context) => {
      if (context?.previous) {
        queryClient.setQueryData(videoStudioKeys.generation(id), context.previous)
      }
      void queryClient.invalidateQueries({ queryKey: videoStudioKeys.generation(id) })
    },
  })
}

export function useVideoRenders(query: PageQuery): UseQueryResult<PageResult<VideoRender>> {
  return useQuery({
    queryKey: videoStudioKeys.renderList(query),
    queryFn: ({ signal }) =>
      request('/video-renders', { query: { ...query }, schema: RenderPageSchema, signal }),
    placeholderData: keepPreviousData,
  })
}

export function useUploadVideoRender(): UseMutationResult<
  UploadVideoRenderResult,
  Error,
  FormData
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (form: FormData) =>
      request('/video-renders', {
        method: 'POST',
        body: form,
        schema: UploadVideoRenderResultSchema,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: videoStudioKeys.renders }),
  })
}

/** 标签页保持挂载以保留表单输入，切换时刷新该页的数据。 */
export function usePublishingTabRefresh(): (tab: PublishingTab) => void {
  const queryClient = useQueryClient()
  return useCallback(
    (tab: PublishingTab) => {
      const keys: Record<PublishingTab, readonly unknown[]> = {
        videos: videoStudioKeys.renders,
        publish: videoPublicationKeys.all,
      }
      void queryClient.invalidateQueries({ queryKey: keys[tab] })
    },
    [queryClient],
  )
}
