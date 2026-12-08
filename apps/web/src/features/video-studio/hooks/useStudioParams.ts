/**
 * @file 视频工作室地址参数
 * @description 把当前标签页、打开的生成任务、待打分成片、汇总范围与发布数据的成片筛选保存在 URL 查询参数中（tab、generation、render、summaryRender、publishRender），刷新或分享链接后能回到同一视图。
 */
import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'

export const STUDIO_TABS = ['generate', 'rate', 'summary', 'videos', 'publish'] as const
export type StudioTab = (typeof STUDIO_TABS)[number]

type ParamPatch = Partial<
  Record<'tab' | 'generation' | 'render' | 'summaryRender' | 'publishRender', string>
>

export function parseStudioTab(value: string | null): StudioTab {
  return STUDIO_TABS.find(tab => tab === value) ?? 'generate'
}

export interface StudioParams {
  tab: StudioTab
  generationId: string | undefined
  renderId: string | undefined
  summaryRenderId: string | undefined
  publishRenderId: string | undefined
  setTab: (tab: StudioTab) => void
  openGeneration: (id: string) => void
  rateRender: (renderId: string) => void
  selectRender: (renderId: string | undefined) => void
  showSummary: (renderId: string | undefined) => void
  setSummaryRender: (renderId: string | undefined) => void
  showPublications: (renderId: string | undefined) => void
}

export function useStudioParams(): StudioParams {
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
      tab: parseStudioTab(params.get('tab')),
      generationId: params.get('generation') ?? undefined,
      renderId: params.get('render') ?? undefined,
      summaryRenderId: params.get('summaryRender') ?? undefined,
      publishRenderId: params.get('publishRender') ?? undefined,
      setTab: tab => update({ tab }),
      openGeneration: id => update({ tab: 'generate', generation: id }),
      rateRender: renderId => update({ tab: 'rate', render: renderId }),
      selectRender: renderId => update({ render: renderId }),
      showSummary: renderId => update({ tab: 'summary', summaryRender: renderId }),
      setSummaryRender: renderId => update({ summaryRender: renderId }),
      showPublications: renderId => update({ tab: 'publish', publishRender: renderId }),
    }),
    [params, update],
  )
}
