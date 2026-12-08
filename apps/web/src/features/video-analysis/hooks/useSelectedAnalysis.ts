/**
 * @file 视频分析地址参数
 * @description 把打开的分析任务保存在 URL 查询参数 analysis 中，刷新或分享链接后能回到同一条记录。
 */
import { useCallback } from 'react'
import { useSearchParams } from 'react-router'

export function useSelectedAnalysis(): [string | undefined, (id: string) => void] {
  const [params, setParams] = useSearchParams()
  const select = useCallback(
    (id: string) =>
      setParams(previous => {
        const next = new URLSearchParams(previous)
        next.set('analysis', id)
        return next
      }),
    [setParams],
  )
  return [params.get('analysis') ?? undefined, select]
}
