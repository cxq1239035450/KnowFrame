/**
 * @file 工作台弹窗的草稿保存
 * @description 把弹窗中的修改组装为手动保存草稿的请求并提交，成功后详情缓存随返回的任务更新；草稿版本冲突时提示已载入最新内容（保存接口失败后会重新读取任务），其他错误直接提示。不送审、不生成。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { App } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useSaveVideoDraft } from '../api/video-drafts.api'
import { isDraftConflict } from '../video-draft'
import { buildCanvasDraftSave, type CanvasDraftPatch } from './canvas-draft'

export interface CanvasDraftSave {
  saving: boolean
  /** 返回是否保存成功 */
  save: (patch: CanvasDraftPatch) => Promise<boolean>
  reportError: (error: unknown) => void
}

export function useCanvasDraftSave(g: VideoGeneration): CanvasDraftSave {
  const { message } = App.useApp()
  const mutation = useSaveVideoDraft()

  const reportError = (error: unknown): void => {
    if (isDraftConflict(error))
      message.warning('草稿已在其他地方更新，已载入最新内容，请确认后重新修改')
    else message.error(getErrorMessage(error))
  }

  const save = async (patch: CanvasDraftPatch): Promise<boolean> => {
    if (mutation.isPending) return false
    const built = buildCanvasDraftSave(g, patch)
    if (!built.ok) {
      message.warning(built.error)
      return false
    }
    try {
      await mutation.mutateAsync({ id: g.id, body: built.value })
      message.success('已保存为新的草稿版本，生成前请重新审核')
      return true
    } catch (error) {
      reportError(error)
      return false
    }
  }

  return { saving: mutation.isPending, save, reportError }
}
