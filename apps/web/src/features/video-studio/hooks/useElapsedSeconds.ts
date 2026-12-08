/**
 * @file 已等待秒数
 * @description 任务执行中每秒刷新一次距开始时间的秒数，用于进度提示；不执行时停止计时。
 */
import { useEffect, useState } from 'react'

const TICK_MS = 1_000

export function useElapsedSeconds(sinceIso: string | undefined, active: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return undefined
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(timer)
  }, [active])
  const since = sinceIso ? Date.parse(sinceIso) : Number.NaN
  if (!active || Number.isNaN(since)) return 0
  return Math.max(0, Math.round((now - since) / 1000))
}
