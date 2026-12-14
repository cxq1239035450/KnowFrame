/**
 * @file 脚本创作页地址参数
 * @description 保存当前生成任务（generation）、打开全部任务抽屉的请求（tasks=1）、要带入的视频分析（fromAnalysis）与创作文案（brief，如热点资讯“用于脚本”）。抽屉和带入都是一次性请求，读取后由页面清除，刷新不会重复打开或覆盖已填写的文案。
 */
import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'

type ParamPatch = Partial<Record<'generation' | 'tasks' | 'fromAnalysis' | 'brief', string>>

export interface StudioParams {
  generationId: string | undefined
  tasksRequested: boolean
  fromAnalysisId: string | undefined
  /** 其他页面（如热点资讯“用于脚本”）带入的创作文案 */
  seedBrief: string | undefined
  openGeneration: (id: string) => void
  closeGeneration: () => void
  clearTaskRequest: () => void
  /** 清除一次性的带入内容：视频分析与创作文案 */
  clearAnalysis: () => void
}

export function useStudioParams(): StudioParams {
  const [params, setParams] = useSearchParams()

  const update = useCallback(
    (patch: ParamPatch, replace = false) =>
      setParams(
        previous => {
          const next = new URLSearchParams(previous)
          Object.entries(patch).forEach(([key, value]) => {
            if (value) next.set(key, value)
            else next.delete(key)
          })
          return next
        },
        { replace },
      ),
    [setParams],
  )

  return useMemo(
    () => ({
      generationId: params.get('generation') ?? undefined,
      tasksRequested: params.get('tasks') === '1',
      fromAnalysisId: params.get('fromAnalysis') ?? undefined,
      seedBrief: params.get('brief') || undefined,
      openGeneration: id => update({ generation: id, fromAnalysis: undefined, brief: undefined }),
      closeGeneration: () => update({ generation: undefined }),
      clearTaskRequest: () => update({ tasks: undefined }, true),
      clearAnalysis: () => update({ fromAnalysis: undefined, brief: undefined }, true),
    }),
    [params, update],
  )
}
