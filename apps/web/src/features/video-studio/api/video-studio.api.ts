/**
 * @file 视频工作室接口与 Query hooks
 * @description 封装工作室的生成任务、脚本审核、定向优化、剪辑合成与成片管理请求，任务执行中自动轮询并刷新相关缓存。
 */
import {
  IntelTopicSchema,
  pageResultSchema,
  type RegenerateVideoScriptRequest,
  type ProductionReviewRequest,
  type VideoRevisionRequest,
  type ComposeVideoRequest,
  type RenderVideoRequest,
  type UpdateVideoPublishCopyRequest,
  UploadVideoRenderResultSchema,
  VideoGenerationSchema,
  VideoClipListSchema,
  VideoRenderSchema,
  VideoStudioMetaSchema,
} from '@knowframe/shared'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef } from 'react'
import { request } from '@/lib/request'
import type { StudioTab } from '../hooks/useStudioParams'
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
  generationList: (query: PageQuery) => [...videoStudioKeys.generationLists, query] as const,
  generation: (id: string) => [...videoStudioKeys.generations, 'detail', id] as const,
  renders: ['video-renders'] as const,
  renderList: (query: PageQuery) => [...videoStudioKeys.renders, 'list', query] as const,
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

export function useVideoClips(id: string, running: boolean, attempt: number) {
  return useQuery({
    queryKey: ['video-clips', id, attempt],
    queryFn: ({ signal }) =>
      request(`/video-generations/${id}/clips`, { schema: VideoClipListSchema, signal }),
    refetchInterval: running ? POLL_INTERVAL_MS : false,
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

/** 执行结束（running 由 true 变 false）时刷新生成记录与成片列表 */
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
      void queryClient.invalidateQueries({ queryKey: ['video-clips', id] })
    }
    wasRunning.current = running === true
  }, [running, queryClient, id])
  return query
}

function useGenerationStepMutation<T>(
  path: 'script' | 'revisions' | 'clip-runs' | 'compositions' | 'production-reviews',
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: T }) =>
      request(`/video-generations/${id}/${path}`, {
        method: 'POST',
        body,
        schema: VideoGenerationSchema,
      }),
    onError: (_, { id }) => {
      // 保存草稿与投递审核任务分两步执行，下发失败也要读取最新版本以便重试。
      void queryClient.invalidateQueries({ queryKey: videoStudioKeys.generation(id) })
    },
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

export function useProductionReview() {
  return useGenerationStepMutation<ProductionReviewRequest>('production-reviews')
}

export function useVideoRevision() {
  return useGenerationStepMutation<VideoRevisionRequest>('revisions')
}

export function useComposeVideo() {
  return useGenerationStepMutation<ComposeVideoRequest>('compositions')
}

export function useGenerateClips() {
  return useGenerationStepMutation<RenderVideoRequest>('clip-runs')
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

/** 标签页保持挂载以保留表单输入，切换时刷新该页的数据。 */
export function useStudioTabRefresh(): (tab: StudioTab) => void {
  const queryClient = useQueryClient()
  return useCallback(
    (tab: StudioTab) => {
      const keys: Record<StudioTab, readonly unknown[]> = {
        generate: videoStudioKeys.generationLists,
        videos: videoStudioKeys.renders,
        publish: videoPublicationKeys.all,
      }
      void queryClient.invalidateQueries({ queryKey: keys[tab] })
    },
    [queryClient],
  )
}
