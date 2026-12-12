/**
 * @file 企业画像接口及 Query hooks
 * @description 封装企业画像的详情、新建（同一官网已有画像时服务端返回 409）、人工编辑、重新生成、删除、提交入库审批，以及由画像生成行业采集配置建议与创建；画像生成中时轮询，编辑或生成完成后刷新工作空间目录。
 */
import {
  type CreateEnterpriseProfileRequest,
  type CreateIntelTopicRequest,
  CreateIntelTopicRequestSchema,
  EnterpriseProfileSchema,
  IntelTopicSchema,
  type RegenerateEnterpriseProfileRequest,
  type UpdateEnterpriseProfileRequest,
} from '@knowframe/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { z } from 'zod'
import { enterpriseKeys } from '@/lib/enterprise-profiles'
import { request } from '@/lib/request'
import { WORKSPACE_DIRECTORY_KEY } from '@/lib/workspace'
import { isProfileGenerating } from '../enterprise-profile'

const POLL_INTERVAL_MS = 3_000

/** 行业采集配置在情报中心的查询 key；由画像创建配置后需要刷新那里的列表与定时采集状态 */
const INTEL_TOPIC_KEYS = [['intel-topics'], ['intel-schedule']] as const

/** 生成结束时刷新列表（下拉中的名称与状态） */
export function useEnterpriseProfile(id: string | undefined) {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: enterpriseKeys.profile(id ?? ''),
    queryFn: ({ signal }) =>
      request(`/enterprise-profiles/${id}`, { schema: EnterpriseProfileSchema, signal }),
    enabled: Boolean(id),
    refetchInterval: ({ state }) =>
      state.data && isProfileGenerating(state.data) ? POLL_INTERVAL_MS : false,
  })
  const generating = query.data ? isProfileGenerating(query.data) : undefined
  const wasGenerating = useRef(false)
  useEffect(() => {
    if (wasGenerating.current && generating === false) {
      void queryClient.invalidateQueries({ queryKey: WORKSPACE_DIRECTORY_KEY })
    }
    wasGenerating.current = generating === true
  }, [generating, queryClient])
  return query
}

function useProfileMutation<T, R>(mutationFn: (input: T) => Promise<R>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: enterpriseKeys.profiles })
      void queryClient.invalidateQueries({ queryKey: WORKSPACE_DIRECTORY_KEY })
    },
  })
}

export function useCreateEnterpriseProfile() {
  return useMutation({
    mutationFn: (body: CreateEnterpriseProfileRequest) =>
      request('/enterprise-profiles', { method: 'POST', body, schema: EnterpriseProfileSchema }),
  })
}

export function useUpdateEnterpriseProfile() {
  return useProfileMutation(({ id, body }: { id: string; body: UpdateEnterpriseProfileRequest }) =>
    request(`/enterprise-profiles/${id}`, {
      method: 'PUT',
      body,
      schema: EnterpriseProfileSchema,
    }),
  )
}

export function useRegenerateEnterpriseProfile() {
  return useProfileMutation(
    ({ id, body }: { id: string; body: RegenerateEnterpriseProfileRequest }) =>
      request(`/enterprise-profiles/${id}/regenerate`, {
        method: 'POST',
        body,
        schema: EnterpriseProfileSchema,
      }),
  )
}

export function useDeleteEnterpriseProfile() {
  return useProfileMutation((id: string) =>
    request(`/enterprise-profiles/${id}`, { method: 'DELETE', schema: z.null() }),
  )
}

export function useSubmitEnterpriseCandidate() {
  return useProfileMutation((id: string) =>
    request(`/enterprise-profiles/${id}/candidates`, {
      method: 'POST',
      schema: EnterpriseProfileSchema,
    }),
  )
}

export function useEnterpriseTopicSuggestion(id: string | undefined) {
  return useQuery({
    queryKey: enterpriseKeys.suggestion(id ?? ''),
    queryFn: ({ signal }) =>
      request(`/intel-topics/from-profile/${id}`, {
        schema: CreateIntelTopicRequestSchema,
        signal,
      }),
    enabled: Boolean(id),
    // 建议随画像内容变化，每次打开确认弹窗都重新读取
    staleTime: 0,
    gcTime: 0,
  })
}

export function useCreateEnterpriseTopic() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: CreateIntelTopicRequest }) =>
      request(`/intel-topics/from-profile/${id}`, {
        method: 'POST',
        body,
        schema: IntelTopicSchema,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: enterpriseKeys.profiles })
      INTEL_TOPIC_KEYS.forEach(queryKey => void queryClient.invalidateQueries({ queryKey }))
    },
  })
}
