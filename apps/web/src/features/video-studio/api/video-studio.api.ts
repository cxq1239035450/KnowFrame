/**
 * @file 视频工作室接口与 Query hooks
 * @description 封装视频工作室的引擎信息、行业下拉（读取行业采集配置）、生成任务（创建、轮询、重新生成脚本、重新 bot 校验脚本、渲染、修改发布文案与 Hashtag）、成片（列表、上传）、评分（查询、提交）与评分汇总请求；生成任务执行中自动轮询，状态变化后刷新相关缓存。
 */
import {
  IntelTopicSchema,
  pageResultSchema,
  type RegenerateVideoScriptRequest,
  type RenderVideoRequest,
  type UpdateVideoPublishCopyRequest,
  type UpsertVideoRatingRequest,
  UploadVideoRenderResultSchema,
  UpsertVideoRatingResultSchema,
  VideoGenerationSchema,
  VideoRatingSchema,
  VideoRatingSummarySchema,
  VideoRenderSchema,
  VideoStudioMetaSchema,
} from '@knowframe/shared'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef } from 'react'
import { request } from '@/lib/request'
import type { StudioTab } from '../hooks/useStudioParams'
import { videoPublicationKeys } from './video-publication.api'
import { shouldPollGeneration } from '../generation-status'
import { buildSummaryQuery, type SummaryFilters } from '../rating-summary'

const POLL_INTERVAL_MS = 3_000

const GenerationPageSchema = pageResultSchema(VideoGenerationSchema)
const RenderPageSchema = pageResultSchema(VideoRenderSchema)
const RatingPageSchema = pageResultSchema(VideoRatingSchema)
const TopicPageSchema = pageResultSchema(IntelTopicSchema)

/** 接口单页上限；行业采集配置通常远少于这个数量，下拉一次读取 */
const TOPIC_QUERY: PageQuery = { page: 1, pageSize: 100 }

export interface PageQuery {
  page: number
  pageSize: number
}

/** 下拉选择只列出最近的成片（接口单页上限）；更早的成片可从“视频列表”进入打分或汇总 */
export const RECENT_RENDER_QUERY: PageQuery = { page: 1, pageSize: 100 }

export interface RatingListQuery extends PageQuery {
  renderId?: string
  raterId?: string
}

const videoStudioKeys = {
  meta: ['video-studio', 'meta'] as const,
  generations: ['video-generations'] as const,
  generationLists: ['video-generations', 'list'] as const,
  generationList: (query: PageQuery) => [...videoStudioKeys.generationLists, query] as const,
  generation: (id: string) => [...videoStudioKeys.generations, 'detail', id] as const,
  renders: ['video-renders'] as const,
  renderList: (query: PageQuery) => [...videoStudioKeys.renders, 'list', query] as const,
  ratings: ['video-ratings'] as const,
  ratingList: (query: RatingListQuery) => [...videoStudioKeys.ratings, 'list', query] as const,
  summary: (filters: SummaryFilters) => [...videoStudioKeys.ratings, 'summary', filters] as const,
  /** 与情报中心的行业采集配置列表共用缓存键，任一处修改配置后都会刷新 */
  topics: ['intel-topics', 'list', TOPIC_QUERY] as const,
}

/** 行业下拉：全部行业采集配置（含停用的，旧配置下审批过的画像与规律仍可使用） */
export function useIndustryTopics() {
  return useQuery({
    queryKey: videoStudioKeys.topics,
    queryFn: ({ signal }) =>
      request('/intel-topics', { query: { ...TOPIC_QUERY }, schema: TopicPageSchema, signal }),
  })
}

export function useVideoStudioMeta() {
  return useQuery({
    queryKey: videoStudioKeys.meta,
    queryFn: ({ signal }) =>
      request('/video-studio/meta', { schema: VideoStudioMetaSchema, signal }),
    staleTime: Infinity,
  })
}

export function useVideoGenerations(query: PageQuery) {
  return useQuery({
    queryKey: videoStudioKeys.generationList(query),
    queryFn: ({ signal }) =>
      request('/video-generations', { query: { ...query }, schema: GenerationPageSchema, signal }),
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) =>
      state.data?.items.some(item => item.running) ? POLL_INTERVAL_MS : false,
  })
}

/** 执行结束（running 由 true 变 false）时刷新生成记录与成片列表，新成片会出现在打分与列表中 */
export function useVideoGeneration(id: string | undefined) {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: videoStudioKeys.generation(id ?? ''),
    queryFn: ({ signal }) =>
      request(`/video-generations/${id}`, { schema: VideoGenerationSchema, signal }),
    enabled: Boolean(id),
    refetchInterval: ({ state }) =>
      state.data && shouldPollGeneration(state.data) ? POLL_INTERVAL_MS : false,
  })
  const running = query.data?.running
  const wasRunning = useRef(false)
  useEffect(() => {
    if (wasRunning.current && running === false) {
      void queryClient.invalidateQueries({ queryKey: videoStudioKeys.generationLists })
      void queryClient.invalidateQueries({ queryKey: videoStudioKeys.renders })
    }
    wasRunning.current = running === true
  }, [running, queryClient])
  return query
}

function useGenerationStepMutation<T>(path: 'script' | 'render') {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: T }) =>
      request(`/video-generations/${id}/${path}`, {
        method: 'POST',
        body,
        schema: VideoGenerationSchema,
      }),
    onSuccess: generation => {
      queryClient.setQueryData(videoStudioKeys.generation(generation.id), generation)
      void queryClient.invalidateQueries({ queryKey: videoStudioKeys.generationLists })
    },
  })
}

export function useCreateVideoGeneration() {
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

export function useRegenerateVideoScript() {
  return useGenerationStepMutation<RegenerateVideoScriptRequest>('script')
}

export function useRenderVideo() {
  return useGenerationStepMutation<RenderVideoRequest>('render')
}

export function useRetryScriptReview() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      request(`/video-generations/${id}/script-reviews`, {
        method: 'POST',
        schema: VideoGenerationSchema,
      }),
    onSuccess: generation => {
      queryClient.setQueryData(videoStudioKeys.generation(generation.id), generation)
    },
  })
}

export function useUpdatePublishCopy() {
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

export function useVideoRenders(query: PageQuery) {
  return useQuery({
    queryKey: videoStudioKeys.renderList(query),
    queryFn: ({ signal }) =>
      request('/video-renders', { query: { ...query }, schema: RenderPageSchema, signal }),
    placeholderData: keepPreviousData,
  })
}

export function useUploadVideoRender() {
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

/** 某评分人对某成片的已有评分（每人每片最多一条），用于回填表单 */
export function useRaterRating(renderId: string | undefined, raterId: string) {
  const query: RatingListQuery = { page: 1, pageSize: 1, renderId, raterId }
  return useQuery({
    queryKey: videoStudioKeys.ratingList(query),
    queryFn: async ({ signal }) => {
      const page = await request('/video-ratings', {
        query: { ...query },
        schema: RatingPageSchema,
        signal,
      })
      return page.items[0] ?? null
    },
    enabled: Boolean(renderId && raterId),
  })
}

export function useUpsertVideoRating() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: UpsertVideoRatingRequest) =>
      request('/video-ratings', { method: 'POST', body, schema: UpsertVideoRatingResultSchema }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: videoStudioKeys.ratings }),
        queryClient.invalidateQueries({ queryKey: videoStudioKeys.renders }),
      ]),
  })
}

/** 标签页保持挂载以保留表单输入，切换时刷新该页的数据，避免看到过期的列表与汇总 */
export function useStudioTabRefresh(): (tab: StudioTab) => void {
  const queryClient = useQueryClient()
  return useCallback(
    (tab: StudioTab) => {
      const keys: Record<StudioTab, readonly unknown[]> = {
        generate: videoStudioKeys.generationLists,
        rate: videoStudioKeys.renders,
        summary: [...videoStudioKeys.ratings, 'summary'],
        videos: videoStudioKeys.renders,
        publish: videoPublicationKeys.all,
      }
      void queryClient.invalidateQueries({ queryKey: keys[tab] })
    },
    [queryClient],
  )
}

export function useVideoRatingSummary(filters: SummaryFilters) {
  return useQuery({
    queryKey: videoStudioKeys.summary(filters),
    queryFn: ({ signal }) =>
      request('/video-ratings/summary', {
        query: buildSummaryQuery(filters),
        schema: VideoRatingSummarySchema,
        signal,
      }),
    placeholderData: keepPreviousData,
  })
}
