/**
 * @file 入库审批地址参数
 * @description 在 URL 中保存工作空间内的状态、来源和候选详情参数，忽略旧链接中的企业范围。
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
        next.delete('profile')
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
