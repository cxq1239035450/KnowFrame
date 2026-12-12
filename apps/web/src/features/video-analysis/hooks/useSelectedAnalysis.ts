/**
 * @file 视频分析地址参数
 * @description 把打开的分析任务保存在 URL 查询参数 analysis 中，刷新或分享链接后能回到同一条记录；默认打开最新记录时用 replace，不在浏览历史中多留一步。
 */
import { useCallback } from 'react'
import { useSearchParams } from 'react-router'

export type SelectAnalysis = (id: string, options?: { replace?: boolean }) => void

export function useSelectedAnalysis(): [string | undefined, SelectAnalysis] {
  const [params, setParams] = useSearchParams()
  const select = useCallback<SelectAnalysis>(
    (id, options) =>
      setParams(
        previous => {
          const next = new URLSearchParams(previous)
          next.set('analysis', id)
          return next
        },
        { replace: options?.replace ?? false },
      ),
    [setParams],
  )
  return [params.get('analysis') ?? undefined, select]
}
