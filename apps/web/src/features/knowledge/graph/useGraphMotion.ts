/**
 * @file 图谱动效偏好
 * @description 向画布和设置面板同步系统的减少动态效果选项，不改写本地偏好。
 */
import { useSyncExternalStore } from 'react'

const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')

function subscribe(callback: () => void): () => void {
  reducedMotion?.addEventListener('change', callback)
  return () => reducedMotion?.removeEventListener('change', callback)
}

function allowsMotion(): boolean {
  return !reducedMotion?.matches
}

export function useGraphMotion(enabled: boolean): boolean {
  const allowed = useSyncExternalStore(subscribe, allowsMotion, allowsMotion)
  return enabled && allowed
}
