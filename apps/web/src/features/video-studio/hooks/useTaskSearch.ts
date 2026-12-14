/**
 * @file 视频任务检索
 * @description 搜索词短暂稳定后按标题或素材检索。更新筛选条件时回到第一页，防止在旧页展示空结果。
 */
import { useEffect, useState } from 'react'
import type { VideoGenerationListQuery, VideoGenerationStatus } from '@knowframe/shared'

export function useTaskSearch(pageSize = 8): {
  keyword: string
  setKeyword: (value: string) => void
  query: VideoGenerationListQuery
  setPage: (page: number) => void
  setStatus: (status?: VideoGenerationStatus) => void
  clear: () => void
} {
  const [keyword, setKeyword] = useState('')
  const [query, setQuery] = useState<VideoGenerationListQuery>({ page: 1, pageSize })
  const value = keyword.trim().slice(0, 100)
  useEffect(() => {
    if (value === (query.keyword ?? '')) return
    const timer = window.setTimeout(
      () => setQuery(old => ({ ...old, keyword: value || undefined, page: 1 })),
      value ? 280 : 0,
    )
    return () => window.clearTimeout(timer)
  }, [value, query.keyword])
  return {
    keyword,
    setKeyword,
    query,
    setPage: (page: number) => setQuery(old => ({ ...old, page })),
    setStatus: (status?: VideoGenerationStatus) => setQuery(old => ({ ...old, status, page: 1 })),
    clear: () => {
      setKeyword('')
      setQuery({ page: 1, pageSize })
    },
  }
}
