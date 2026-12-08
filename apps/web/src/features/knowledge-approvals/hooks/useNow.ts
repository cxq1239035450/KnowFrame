/**
 * @file 当前时间
 * @description 启用时按固定间隔刷新的当前时间戳，用于判断评估是否卡住；未启用时不计时。
 */
import { useEffect, useState } from 'react'

export function useNow(active: boolean, intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return undefined
    const timer = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(timer)
  }, [active, intervalMs])
  return now
}
