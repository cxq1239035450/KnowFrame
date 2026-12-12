/**
 * @file 视频工作室地址参数
 * @description 保存标签页、生成任务和发布数据筛选条件。已停用的评分链接进入成片列表。
 */
import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'

export const STUDIO_TABS = ['generate', 'videos', 'publish'] as const
export type StudioTab = (typeof STUDIO_TABS)[number]

type ParamPatch = Partial<Record<'tab' | 'generation' | 'publishRender', string>>

export function parseStudioTab(value: string | null): StudioTab {
  if (value === 'rate' || value === 'summary') return 'videos'
  return STUDIO_TABS.find(tab => tab === value) ?? 'generate'
}

export interface StudioParams {
  tab: StudioTab
  generationId: string | undefined
  publishRenderId: string | undefined
  setTab: (tab: StudioTab) => void
  openGeneration: (id: string) => void
  closeGeneration: () => void
  showPublications: (renderId: string | undefined) => void
}

export function useStudioParams(): StudioParams {
  const [params, setParams] = useSearchParams()

  const update = useCallback(
    (patch: ParamPatch) =>
      setParams(previous => {
        const next = new URLSearchParams(previous)
        next.delete('render')
        next.delete('summaryRender')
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
      tab: parseStudioTab(params.get('tab')),
      generationId: params.get('generation') ?? undefined,
      publishRenderId: params.get('publishRender') ?? undefined,
      setTab: tab => update({ tab }),
      openGeneration: id => update({ tab: 'generate', generation: id }),
      closeGeneration: () => update({ generation: undefined }),
      showPublications: renderId => update({ tab: 'publish', publishRender: renderId }),
    }),
    [params, update],
  )
}
