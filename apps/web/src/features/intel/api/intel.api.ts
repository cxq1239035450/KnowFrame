/**
 * @file 情报接口与 Query hooks
 * @description 封装情报资料分页查询，以及采集批次的列表、详情、手动采集（热点资讯按关键词，爆款内容按关键词 / Hashtag 与版位，均可关联行业采集配置）、重新 bot 校验与重新生成爆款规律总结；有批次在采集、校验或总结时轮询，批次结束后刷新资料、爆款内容与用户画像列表。
 */
import {
  type CreateIntelCollectionRequest,
  type CreateSocialCollectionRequest,
  type IntelCollection,
  type IntelCollectionListQuery,
  IntelCollectionSchema,
  IntelCollectionStatus,
  IntelItemSchema,
  type IntelListQuery,
  pageResultSchema,
} from '@knowframe/shared'
import {
  keepPreviousData,
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { request } from '@/lib/request'
import { isCollectionActive, shouldPollCollection } from '../intel-collection'
import { socialKeys } from './intel-social.api'

const POLL_INTERVAL_MS = 3_000

const IntelPageSchema = pageResultSchema(IntelItemSchema)
const CollectionPageSchema = pageResultSchema(IntelCollectionSchema)

const intelKeys = {
  items: ['intel-items'] as const,
  itemList: (query: Partial<IntelListQuery>) => [...intelKeys.items, query] as const,
  collections: ['intel-collections'] as const,
  collectionLists: ['intel-collections', 'list'] as const,
  collectionList: (query: IntelCollectionListQuery) =>
    [...intelKeys.collectionLists, query] as const,
  collection: (id: string) => [...intelKeys.collections, 'detail', id] as const,
}

export function useIntelList(query: Partial<IntelListQuery>, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: intelKeys.itemList(query),
    queryFn: ({ signal }) => request('/intel-items', { query, schema: IntelPageSchema, signal }),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
  })
}

/** 批次结束后刷新采集结果：资料、爆款内容与采集后生成的用户画像 */
function invalidateCollectedData(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: intelKeys.items })
  void queryClient.invalidateQueries({ queryKey: socialKeys.videos })
  void queryClient.invalidateQueries({ queryKey: socialKeys.personas })
}

/** 进行中的批次数量减少时（有批次结束），刷新采集结果，新采集的资料会出现在列表中 */
function useRefreshItemsWhenSettled(activeCount: number | undefined): void {
  const queryClient = useQueryClient()
  const previous = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (previous.current !== undefined && activeCount !== undefined) {
      if (activeCount < previous.current) invalidateCollectedData(queryClient)
    }
    previous.current = activeCount
  }, [activeCount, queryClient])
}

export function useIntelCollections(query: IntelCollectionListQuery) {
  const result = useQuery({
    queryKey: intelKeys.collectionList(query),
    queryFn: ({ signal }) =>
      request('/intel-collections', {
        query: { ...query },
        schema: CollectionPageSchema,
        signal,
      }),
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) =>
      state.data?.items.some(shouldPollCollection) ? POLL_INTERVAL_MS : false,
  })
  const collectingCount = result.data?.items.filter(
    item => item.status === IntelCollectionStatus.COLLECTING,
  ).length
  // 采集阶段结束（进入 bot 校验或完成）时数据已入库，立即刷新列表，不必等校验全部结束
  useRefreshItemsWhenSettled(collectingCount)
  useRefreshItemsWhenSettled(result.data?.items.filter(isCollectionActive).length)
  return result
}

export function useIntelCollection(id: string | undefined) {
  const queryClient = useQueryClient()
  const result = useQuery({
    queryKey: intelKeys.collection(id ?? ''),
    queryFn: ({ signal }) =>
      request(`/intel-collections/${id}`, { schema: IntelCollectionSchema, signal }),
    enabled: Boolean(id),
    refetchInterval: ({ state }) =>
      state.data && shouldPollCollection(state.data) ? POLL_INTERVAL_MS : false,
  })
  const collecting = result.data
    ? result.data.status === IntelCollectionStatus.COLLECTING
    : undefined
  const wasCollecting = useRef(false)
  useEffect(() => {
    if (wasCollecting.current && collecting === false) {
      void queryClient.invalidateQueries({ queryKey: intelKeys.collectionLists })
      invalidateCollectedData(queryClient)
    }
    wasCollecting.current = collecting === true
  }, [collecting, queryClient])

  const active = result.data ? isCollectionActive(result.data) : undefined
  const wasActive = useRef(false)
  useEffect(() => {
    if (wasActive.current && active === false) {
      void queryClient.invalidateQueries({ queryKey: intelKeys.collectionLists })
      invalidateCollectedData(queryClient)
    }
    wasActive.current = active === true
  }, [active, queryClient])
  return result
}

function useCollectionMutation<T>(mutationFn: (input: T) => Promise<IntelCollection>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: collection => {
      queryClient.setQueryData(intelKeys.collection(collection.id), collection)
      void queryClient.invalidateQueries({ queryKey: intelKeys.collectionLists })
    },
  })
}

export function useCreateIntelCollection() {
  return useCollectionMutation((body: CreateIntelCollectionRequest) =>
    request('/intel-collections', { method: 'POST', body, schema: IntelCollectionSchema }),
  )
}

export function useCreateSocialCollection() {
  return useCollectionMutation((body: CreateSocialCollectionRequest) =>
    request('/intel-collections/social-videos', {
      method: 'POST',
      body,
      schema: IntelCollectionSchema,
    }),
  )
}

export function useRetryTrendSummary() {
  return useCollectionMutation((id: string) =>
    request(`/intel-collections/${id}/summaries`, {
      method: 'POST',
      schema: IntelCollectionSchema,
    }),
  )
}

export function useRetryCollectionReview() {
  return useCollectionMutation((id: string) =>
    request(`/intel-collections/${id}/reviews`, { method: 'POST', schema: IntelCollectionSchema }),
  )
}
