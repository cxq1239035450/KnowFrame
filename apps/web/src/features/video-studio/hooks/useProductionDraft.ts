/**
 * @file 分镜草稿会话
 * @description 以企业、任务和脚本基线隔离标签页草稿。存储不可用时允许在内存中继续编辑并提示用户。服务端更新了已保存内容时，未修改的草稿自动跟随，已修改的草稿保持不变。
 */
import { useState } from 'react'
import type { VideoGeneration, VideoStudioMeta } from '@knowframe/shared'
import { workspaceStorageKey } from '@/lib/workspace'
import {
  type ProductionDraft,
  readProductionDraft,
  savedProductionDraft,
} from '../production-draft'

interface DraftSession {
  value: ProductionDraft
  restored: boolean
  persisted: boolean
  modified: boolean
  resetKey: number
  change: (patch: Partial<ProductionDraft>) => void
  reset: () => void
  discard: () => void
}

export function useProductionDraft(
  g: VideoGeneration,
  engine: VideoStudioMeta['clipEngine'],
): DraftSession {
  const key = workspaceStorageKey('knowframe.video-production') + ':' + g.id
  const saved = savedProductionDraft(g, engine)
  const baseline = JSON.stringify([g.attempt, saved])
  const [initial] = useState(() => {
    try {
      return readProductionDraft(sessionStorage.getItem(key), baseline)
    } catch {
      return undefined
    }
  })
  const [value, setValue] = useState(initial ?? saved)
  const [restored, setRestored] = useState(Boolean(initial))
  const [persisted, setPersisted] = useState(true)
  const [resetKey, setResetKey] = useState(0)
  const savedJson = JSON.stringify(saved)
  const [base, setBase] = useState(savedJson)
  // 服务端在同一轮次内改了分镜（例如素材拓展绑定参考图）时，未修改的草稿跟随新内容，避免送审时覆盖
  if (base !== savedJson) {
    setBase(savedJson)
    if (JSON.stringify(value) === base) {
      setValue(saved)
      setResetKey(n => n + 1)
    }
  }
  const discard = (): void => {
    try {
      sessionStorage.removeItem(key)
    } catch {
      setPersisted(false)
    }
    setRestored(false)
  }
  const change = (patch: Partial<ProductionDraft>): void => {
    const draft = { ...value, ...patch }
    setValue(draft)
    setRestored(false)
    if (JSON.stringify(draft) === JSON.stringify(saved)) return discard()
    try {
      sessionStorage.setItem(key, JSON.stringify({ baseline, draft }))
      setPersisted(true)
    } catch {
      setPersisted(false)
    }
  }
  return {
    value,
    restored,
    persisted,
    resetKey,
    change,
    discard,
    modified: JSON.stringify(value) !== JSON.stringify(saved),
    reset: () => {
      setValue(saved)
      setResetKey(n => n + 1)
      discard()
    },
  }
}
