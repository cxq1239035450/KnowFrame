/**
 * @file 分镜草稿会话
 * @description 以企业、任务和脚本基线隔离标签页草稿。存储不可用时允许在内存中继续编辑并提示用户。服务端更新了已保存内容时，未修改的草稿自动跟随，已修改的草稿保持不变；保存草稿、恢复历史版本或选择载入最新内容后调用 follow，下一次服务端内容更新时无论是否修改都改用服务端内容（服务端会规整文字，本地内容与保存结果不一定逐字相同）。重置在下一次渲染时取最新的已保存内容。
 */
import { useState } from 'react'
import type { VideoGeneration, VideoStudioMeta } from '@knowframe/shared'
import { workspaceStorageKey } from '@/lib/workspace'
import {
  type DraftSync,
  type ProductionDraft,
  readProductionDraft,
  savedProductionDraft,
  syncProductionDraft,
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
  follow: () => void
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
  const [sync, setSync] = useState<DraftSync>(() => ({
    value: initial ?? saved,
    base: JSON.stringify(saved),
    following: false,
    resetting: false,
  }))
  const [restored, setRestored] = useState(Boolean(initial))
  const [persisted, setPersisted] = useState(true)
  const [resetKey, setResetKey] = useState(0)
  // 服务端在同一轮次内改了分镜（例如素材拓展绑定参考图）时，未修改的草稿跟随新内容，避免送审时覆盖
  const next = syncProductionDraft(sync, saved)
  if (next) {
    const { replaced, ...state } = next
    setSync(state)
    if (replaced) setResetKey(n => n + 1)
  }
  const value = next?.value ?? sync.value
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
    setSync(s => ({ ...s, value: draft, following: false }))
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
      setSync(s => ({ ...s, resetting: true }))
      discard()
    },
    follow: () => {
      discard()
      setSync(s => ({ ...s, following: true }))
    },
  }
}
