/**
 * @file 行业采集配置、爆款内容与用户画像接口及 Query hooks
 * @description 封装行业采集配置的列表、新增、修改（含启停；名称重复时服务端返回 409）、关联历史数据数量与删除（软删除，删除后刷新配置、定时状态、企业画像与带配置名称的批次、资讯、内容、画像列表），爆款内容的列表（批次采集中边采边存时可轮询）与详情，用户画像的列表（默认每个行业采集配置 × 版位 × 市场 × 语言的最新版本）与重新生成，以及定时采集状态；有画像在推断中时轮询画像列表。
 */
import {
  AudiencePersonaSchema,
  type AudiencePersonaListQuery,
  type CreateAudiencePersonaRequest,
  type CreateIntelTopicRequest,
  IntelScheduleSchema,
  IntelTopicSchema,
  type IntelTopicListQuery,
  IntelTopicUsageSchema,
  pageResultSchema,
  SocialVideoSchema,
  type SocialVideoListQuery,
  type UpdateIntelTopicRequest,
} from '@knowframe/shared'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { enterpriseKeys } from '@/lib/enterprise-profiles'
import { request } from '@/lib/request'
import { hasGeneratingPersona } from '../audience-persona'

const POLL_INTERVAL_MS = 3_000

/** 接口单页上限；行业采集配置通常远少于这个数量，下拉选择一次读取 */
const TOPIC_CATALOG_SIZE = 100

const IntelTopicPageSchema = pageResultSchema(IntelTopicSchema)
const SocialVideoPageSchema = pageResultSchema(SocialVideoSchema)
const PersonaPageSchema = pageResultSchema(AudiencePersonaSchema)

export const socialKeys = {
  topics: ['intel-topics'] as const,
  topicList: (query: Partial<IntelTopicListQuery>) =>
    [...socialKeys.topics, 'list', query] as const,
  videos: ['social-videos'] as const,
  videoList: (query: Partial<SocialVideoListQuery>) =>
    [...socialKeys.videos, 'list', query] as const,
  video: (id: string) => [...socialKeys.videos, 'detail', id] as const,
  personas: ['audience-personas'] as const,
  personaList: (query: Partial<AudiencePersonaListQuery>) =>
    [...socialKeys.personas, 'list', query] as const,
  schedule: ['intel-schedule'] as const,
}

export function useIntelTopics(query: Partial<IntelTopicListQuery>) {
  return useQuery({
    queryKey: socialKeys.topicList(query),
    queryFn: ({ signal }) =>
      request('/intel-topics', { query: { ...query }, schema: IntelTopicPageSchema, signal }),
    placeholderData: keepPreviousData,
  })
}

/** 下拉选择用的全部行业采集配置；enabledOnly 时只含启用中的 */
export function useIntelTopicCatalog(enabledOnly = false) {
  return useIntelTopics({
    page: 1,
    pageSize: TOPIC_CATALOG_SIZE,
    ...(enabledOnly ? { enabled: true } : {}),
  })
}

function useIntelTopicMutation<T, R>(mutationFn: (input: T) => Promise<R>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: socialKeys.topics })
      // 参与定时的配置数与下次执行时间显示在定时采集状态里
      void queryClient.invalidateQueries({ queryKey: socialKeys.schedule })
    },
  })
}

export function useCreateIntelTopic() {
  return useIntelTopicMutation((body: CreateIntelTopicRequest) =>
    request('/intel-topics', { method: 'POST', body, schema: IntelTopicSchema }),
  )
}

export function useIntelTopicUsage(id: string) {
  return useQuery({
    queryKey: [...socialKeys.topics, 'usage', id] as const,
    queryFn: ({ signal }) =>
      request(`/intel-topics/${id}/usage`, { schema: IntelTopicUsageSchema, signal }),
  })
}

/** 删除后历史数据显示的配置名称会带“（已删除）”，相关列表一起刷新 */
export function useDeleteIntelTopic() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      request(`/intel-topics/${id}`, { method: 'DELETE', schema: z.null() }),
    onSuccess: () => {
      for (const queryKey of [
        socialKeys.topics,
        socialKeys.schedule,
        socialKeys.videos,
        socialKeys.personas,
        ['intel-collections'],
        ['intel-items'],
        enterpriseKeys.profiles,
      ]) {
        void queryClient.invalidateQueries({ queryKey })
      }
    },
  })
}

export function useUpdateIntelTopic() {
  return useIntelTopicMutation(({ id, body }: { id: string; body: UpdateIntelTopicRequest }) =>
    request(`/intel-topics/${id}`, { method: 'PATCH', body, schema: IntelTopicSchema }),
  )
}

export function useSocialVideos(
  query: Partial<SocialVideoListQuery>,
  options: { enabled?: boolean; poll?: boolean } = {},
) {
  return useQuery({
    queryKey: socialKeys.videoList(query),
    queryFn: ({ signal }) =>
      request('/social-videos', { query: { ...query }, schema: SocialVideoPageSchema, signal }),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
    refetchInterval: options.poll ? POLL_INTERVAL_MS : false,
  })
}

export function useSocialVideo(id: string | undefined) {
  return useQuery({
    queryKey: socialKeys.video(id ?? ''),
    queryFn: ({ signal }) => request(`/social-videos/${id}`, { schema: SocialVideoSchema, signal }),
    enabled: Boolean(id),
  })
}

export function useAudiencePersonas(
  query: Partial<AudiencePersonaListQuery>,
  options: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: socialKeys.personaList(query),
    queryFn: ({ signal }) =>
      request('/audience-personas', { query: { ...query }, schema: PersonaPageSchema, signal }),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
    refetchInterval: ({ state }) =>
      hasGeneratingPersona(state.data?.items) ? POLL_INTERVAL_MS : false,
  })
}

/** 按已采集的爆款内容生成新的画像版本；没有内容或已在推断中时服务端返回 409 */
export function useGeneratePersona() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateAudiencePersonaRequest) =>
      request('/audience-personas', { method: 'POST', body, schema: AudiencePersonaSchema }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: socialKeys.personas })
    },
  })
}

export function useIntelSchedule() {
  return useQuery({
    queryKey: socialKeys.schedule,
    queryFn: ({ signal }) => request('/intel-schedule', { schema: IntelScheduleSchema, signal }),
  })
}
