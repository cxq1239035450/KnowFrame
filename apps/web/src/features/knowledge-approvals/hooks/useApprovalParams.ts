/**
 * @file 入库审批地址参数
 * @description 把状态筛选、来源筛选与打开的候选保存在 URL 查询参数中（status、source、candidate），其他页面可以直接链接到某个候选。
 */
import type { KnowledgeCandidateSource } from '@knowframe/shared'
import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'
import {
  type CandidateStatusFilter,
  DEFAULT_STATUS_FILTER,
  parseSourceFilter,
  parseStatusFilter,
} from '../candidate-status'

type ParamPatch = Partial<Record<'status' | 'source' | 'candidate', string | undefined>>

export interface ApprovalParams {
  status: CandidateStatusFilter
  source: KnowledgeCandidateSource | undefined
  candidateId: string | undefined
  setStatus: (status: CandidateStatusFilter) => void
  setSource: (source: KnowledgeCandidateSource | undefined) => void
  openCandidate: (id: string | undefined) => void
}

export function useApprovalParams(): ApprovalParams {
  const [params, setParams] = useSearchParams()

  const update = useCallback(
    (patch: ParamPatch) =>
      setParams(previous => {
        const next = new URLSearchParams(previous)
        Object.entries(patch).forEach(([key, value]) => {
          if (value) next.set(key, value)
          else next.delete(key)
        })
        return next
      }),
    [setParams],
  )

  return useMemo(
    () => ({
      status: parseStatusFilter(params.get('status')),
      source: parseSourceFilter(params.get('source')),
      candidateId: params.get('candidate') ?? undefined,
      setStatus: status =>
        update({ status: status === DEFAULT_STATUS_FILTER ? undefined : status }),
      setSource: source => update({ source }),
      openCandidate: id => update({ candidate: id }),
    }),
    [params, update],
  )
}
