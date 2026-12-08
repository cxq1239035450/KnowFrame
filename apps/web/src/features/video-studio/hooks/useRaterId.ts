/**
 * @file 评分人 ID
 * @description 读取并持久化当前评分人 ID（localStorage），为空时使用默认评分人；存储不可用时只在内存中保留。
 */
import { useCallback, useState } from 'react'
import { normalizeRaterId } from '../rating-form'

const STORAGE_KEY = 'video-rating:rater'

function readStoredRaterId(): string {
  try {
    return normalizeRaterId(localStorage.getItem(STORAGE_KEY))
  } catch {
    return normalizeRaterId(null)
  }
}

export function useRaterId(): [string, (value: string) => void] {
  const [raterId, setRaterId] = useState(readStoredRaterId)
  const update = useCallback((value: string) => {
    const next = normalizeRaterId(value)
    setRaterId(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // 隐私模式等场景下 localStorage 不可写，评分人只在本次会话内有效
    }
  }, [])
  return [raterId, update]
}
