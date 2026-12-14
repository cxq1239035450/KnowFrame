/**
 * @file 成片与发布页地址参数
 * @description 保存标签页（videos 成片列表 / publish 发布与数据）、发布记录按成片筛选（publishRender）与来源任务（generation）。旧的评分标签进入成片列表。
 */
import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'

export const PUBLISHING_TABS = ['videos', 'publish'] as const
export type PublishingTab = (typeof PUBLISHING_TABS)[number]

type ParamPatch = Partial<Record<'tab' | 'publishRender', string>>

export function parsePublishingTab(value: string | null): PublishingTab {
  return PUBLISHING_TABS.find(tab => tab === value) ?? 'videos'
}

export interface PublishingParams {
  tab: PublishingTab
  generationId: string | undefined
  publishRenderId: string | undefined
  setTab: (tab: PublishingTab) => void
  showPublications: (renderId: string | undefined) => void
}

export function usePublishingParams(): PublishingParams {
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
      tab: parsePublishingTab(params.get('tab')),
      generationId: params.get('generation') ?? undefined,
      publishRenderId: params.get('publishRender') ?? undefined,
      setTab: tab => update({ tab }),
      showPublications: renderId => update({ tab: 'publish', publishRender: renderId }),
    }),
    [params, update],
  )
}
