/**
 * @file 草稿保存、恢复与冲突处理
 * @description 手动保存分镜页当前内容为草稿（不送审、不生成），恢复历史版本，并统一处理草稿版本冲突：其他页面保存过或系统自动绑定了素材时，让用户选择载入最新内容或保留本地修改。成功后让本地草稿跟随服务端保存结果。
 */
import type { RenderVideoRequest, VideoGeneration } from '@knowframe/shared'
import { App } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useRestoreVideoDraft, useSaveVideoDraft } from '../api/video-drafts.api'
import { buildDraftSaveBody, isDraftConflict } from '../video-draft'

interface DraftControl {
  reset: () => void
  follow: () => void
}

export interface DraftSaveActions {
  saving: boolean
  restoring: boolean
  /** 返回是否保存成功；没有可保存的内容或正在保存时返回 false */
  save: () => Promise<boolean>
  restore: (revision: number) => Promise<boolean>
  reportError: (error: unknown) => void
}

export function useDraftSave(
  g: VideoGeneration,
  body: RenderVideoRequest | undefined,
  draft: DraftControl,
): DraftSaveActions {
  const { message, modal } = App.useApp()
  const saveMutation = useSaveVideoDraft()
  const restoreMutation = useRestoreVideoDraft()

  const reportError = (error: unknown): void => {
    if (!isDraftConflict(error)) {
      message.error(getErrorMessage(error))
      return
    }
    modal.confirm({
      title: '草稿已被更新',
      content:
        '你编辑期间，草稿已在其他页面保存，或系统自动绑定了素材。载入最新内容会放弃本页未保存的修改；保留修改后再次提交会覆盖最新内容。',
      okText: '载入最新内容',
      cancelText: '保留我的修改',
      onOk: () => {
        draft.reset()
        draft.follow()
      },
    })
  }

  const save = async (): Promise<boolean> => {
    const request = body && buildDraftSaveBody(g, body)
    if (!request || saveMutation.isPending) return false
    try {
      await saveMutation.mutateAsync({ id: g.id, body: request })
      draft.follow()
      message.success('草稿已保存')
      return true
    } catch (error) {
      reportError(error)
      return false
    }
  }

  const restore = async (revision: number): Promise<boolean> => {
    if (g.draftRevision === undefined || restoreMutation.isPending) return false
    try {
      await restoreMutation.mutateAsync({
        id: g.id,
        revision,
        body: { attempt: g.attempt, draftRevision: g.draftRevision },
      })
      draft.reset()
      draft.follow()
      message.success(`已恢复到版本 ${revision}，请重新审核后再生成`)
      return true
    } catch (error) {
      reportError(error)
      return false
    }
  }

  return {
    saving: saveMutation.isPending,
    restoring: restoreMutation.isPending,
    save,
    restore,
    reportError,
  }
}
