/**
 * @file 生成视频页地址参数
 * @description 把生成视频页当前打开的生成任务保存在 URL 查询参数 generation 中，刷新或分享链接后能回到同一任务。
 */
import { useCallback } from 'react'
import { useSearchParams } from 'react-router'

export interface ProductionParams {
  generationId: string | undefined
  openGeneration: (id: string) => void
}

export function useProductionParams(): ProductionParams {
  const [params, setParams] = useSearchParams()
  const openGeneration = useCallback(
    (id: string) =>
      setParams(previous => {
        const next = new URLSearchParams(previous)
        next.set('generation', id)
        return next
      }),
    [setParams],
  )
  return { generationId: params.get('generation') ?? undefined, openGeneration }
}
