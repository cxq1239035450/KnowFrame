/**
 * @file 防抖取值
 * @description 值的内容（按 JSON 比较）停止变化指定时长后才返回新值，供按草稿发起的预检等请求减少调用；只适用于可序列化的值。
 */
import { useEffect, useState } from 'react'

export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const key = JSON.stringify(value) ?? ''
  const [settled, setSettled] = useState({ key, value })
  useEffect(() => {
    if (key === settled.key) return
    const timer = setTimeout(() => setSettled({ key, value }), delayMs)
    return () => clearTimeout(timer)
  }, [key, value, delayMs, settled.key])
  return settled.value
}
