/**
 * @file 剪辑草稿与撤销历史
 * @description 一次挂载对应同一时间轴。编辑立即保存至本标签页，恢复时使用最新的可用镜头清单校验，提交受理后清理草稿。
 */
import { type VideoEdit, type VideoGeneration } from '@knowframe/shared'
import { useState } from 'react'
import { currentWorkspaceId } from '@/lib/workspace'
import { editDraftKey, readEditDraft, sameEdit, saveEditDraft } from '../video-edit-draft'

interface EditDraft {
  edit: VideoEdit
  dirty: boolean
  hint: string
  patch: (change: Partial<VideoEdit>) => void
  undo?: () => void
  redo?: () => void
  reset: () => void
  clear: () => void
}

interface HistoryState {
  past: VideoEdit[]
  edit: VideoEdit
  future: VideoEdit[]
  hint: string
}

export function useEditDraft(generation: VideoGeneration, initial: VideoEdit): EditDraft {
  const key = editDraftKey(currentWorkspaceId(), generation)
  const [state, setState] = useState<HistoryState>(() => {
    const restored = readEditDraft(key, initial.clipIds.length)
    return {
      past: [],
      edit: restored ?? initial,
      future: [],
      hint: restored ? '已恢复本标签页的剪辑草稿' : '',
    }
  })
  const { past, edit, future, hint } = state
  const apply = (next: VideoEdit, before: VideoEdit[], after: VideoEdit[]): void => {
    const changed = !sameEdit(next, initial)
    const saved = saveEditDraft(key, changed ? next : undefined)
    setState({
      past: before.slice(-60),
      edit: next,
      future: after,
      hint: !saved ? '浏览器无法保存草稿，离开前请提交合成' : changed ? '草稿已保存到本标签页' : '',
    })
  }
  return {
    edit,
    dirty: !sameEdit(edit, initial),
    hint,
    patch: change => {
      const next = { ...edit, ...change }
      if (!sameEdit(next, edit)) apply(next, [...past, edit], [])
    },
    undo: past.length ? () => apply(past.at(-1)!, past.slice(0, -1), [edit, ...future]) : undefined,
    redo: future.length ? () => apply(future[0]!, [...past, edit], future.slice(1)) : undefined,
    reset: () => apply(initial, [...past, edit], []),
    clear: () => saveEditDraft(key),
  }
}
