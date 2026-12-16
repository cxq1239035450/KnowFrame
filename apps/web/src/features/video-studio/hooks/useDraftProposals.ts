/**
 * @file 草稿修改提案的审阅、应用与撤销
 * @description 管理创作助手提案在分镜区的审阅状态（勾选项、选择用提案覆盖的冲突项），并完成应用流程：分镜页有未保存的修改时先保存；再从缓存读取最新任务，确认提案仍待处理，在本地用 applyDraftPatch 应用所选项，保存为创作助手来源的新版本（带轮次与草稿版本号，冲突走统一的草稿冲突处理），最后记录提案结果。应用后保留撤销入口（恢复到应用前的版本），草稿再次变化后撤销入口消失。放弃只记录结果，不改草稿。
 */
import {
  applyDraftPatch,
  type AssistantConversationDetail,
  type AssistantToolCall,
  AssistantProposalDecision,
  AssistantToolCallStatus,
  type VideoGeneration,
} from '@knowframe/shared'
import { useQueryClient } from '@tanstack/react-query'
import { App } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import { draftCopilotKeys, useRecordDraftProposal } from '../api/draft-copilot.api'
import { useRestoreVideoDraft, useSaveVideoDraft } from '../api/video-drafts.api'
import { videoStudioKeys } from '../api/video-studio.api'
import { buildCopilotSaveBody, defaultSelection, draftSnapshotOf } from '../draft-patch-view'

export interface ProposalRef {
  messageId: string
  call: AssistantToolCall
}

export interface AppliedProposal {
  /** 应用后保存的版本 */
  revision: number
  /** 应用前的版本，撤销时恢复到它 */
  previous: number
  applied: number
  total: number
}

interface Options {
  generation: VideoGeneration
  /** 分镜页有未保存的内容修改 */
  modified: boolean
  /** 不能保存或应用的原因（任务执行中、不支持草稿等） */
  blockedReason: string | undefined
  onSave: () => Promise<boolean>
  draft: { reset: () => void; follow: () => void }
  reportError: (error: unknown) => void
}

export interface DraftProposalActions {
  reviewing: ProposalRef | undefined
  selected: ReadonlySet<string>
  overrides: ReadonlySet<string>
  /** 正在应用或放弃的提案 `${messageId}:${toolCallId}` */
  busyKey: string | undefined
  blockedReason: string | undefined
  lastApplied: AppliedProposal | undefined
  undoing: boolean
  /** 返回是否进入了审阅 */
  open: (ref: ProposalRef) => Promise<boolean>
  close: () => void
  toggle: (opId: string, checked: boolean) => void
  /** 冲突项：true 用提案覆盖（并勾选），false 保留我的修改 */
  override: (opId: string, useProposal: boolean) => void
  /** 不传勾选时应用全部可直接应用的项 */
  apply: (
    ref: ProposalRef,
    selection?: { selected: ReadonlySet<string>; overrides: ReadonlySet<string> },
  ) => Promise<void>
  dismiss: (ref: ProposalRef) => Promise<void>
  undo: () => Promise<void>
  clearApplied: () => void
}

const refKey = (ref: ProposalRef): string => `${ref.messageId}:${ref.call.id}`

export function useDraftProposals({
  generation: g,
  modified,
  blockedReason,
  onSave,
  draft,
  reportError,
}: Options): DraftProposalActions {
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const saveMutation = useSaveVideoDraft()
  const restoreMutation = useRestoreVideoDraft()
  const record = useRecordDraftProposal(g.id)
  const [reviewing, setReviewing] = useState<ProposalRef>()
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [overrides, setOverrides] = useState<ReadonlySet<string>>(new Set())
  const [busyKey, setBusyKey] = useState<string>()
  const [applied, setApplied] = useState<AppliedProposal>()
  const lastApplied = applied && applied.revision === g.draftRevision ? applied : undefined

  const latest = (): VideoGeneration =>
    queryClient.getQueryData<VideoGeneration>(videoStudioKeys.generation(g.id)) ?? g

  const stillOpen = (ref: ProposalRef): boolean => {
    const conversation = queryClient.getQueryData<AssistantConversationDetail>(
      draftCopilotKeys.conversation(g.id),
    )
    const call = conversation?.messages
      .find(item => item.id === ref.messageId)
      ?.toolCalls.find(item => item.id === ref.call.id)
    return (call ?? ref.call).status === AssistantToolCallStatus.PROPOSED
  }

  /** 提案按已保存的草稿预演，先保存分镜页的修改 */
  const saveFirst = async (): Promise<boolean> => {
    if (!modified) return true
    if (blockedReason) {
      message.warning(`分镜页的修改不能保存（${blockedReason}），请先处理后再查看提案`)
      return false
    }
    return onSave()
  }

  const open = async (ref: ProposalRef): Promise<boolean> => {
    if (!ref.call.proposal || !(await saveFirst())) return false
    setSelected(defaultSelection(latest(), ref.call.proposal))
    setOverrides(new Set())
    setReviewing(ref)
    return true
  }

  const close = (): void => setReviewing(undefined)

  const apply: DraftProposalActions['apply'] = async (ref, selection) => {
    const proposal = ref.call.proposal
    if (!proposal || busyKey) return
    if (blockedReason && !modified) {
      message.warning(blockedReason)
      return
    }
    setBusyKey(refKey(ref))
    try {
      if (!(await saveFirst())) return
      if (!stillOpen(ref)) {
        message.warning('这份提案已处理或已被新提案取代')
        close()
        return
      }
      const current = latest()
      const result = applyDraftPatch(draftSnapshotOf(current), proposal, {
        currentRevision: current.draftRevision ?? 0,
        durationSec: current.durationSec,
        selected: selection?.selected ?? defaultSelection(current, proposal),
        overrides: selection?.overrides,
      })
      if (result.error) {
        message.error(`不能应用：${result.error}`)
        return
      }
      const body = buildCopilotSaveBody(current, result.draft)
      if (!result.appliedOpIds.length || !body) {
        message.warning('没有可以应用的修改项')
        return
      }
      let saved: VideoGeneration
      try {
        saved = await saveMutation.mutateAsync({ id: current.id, body })
      } catch (error) {
        reportError(error)
        return
      }
      draft.reset()
      draft.follow()
      close()
      if (saved.draftRevision !== undefined && current.draftRevision !== undefined) {
        setApplied({
          revision: saved.draftRevision,
          previous: current.draftRevision,
          applied: result.appliedOpIds.length,
          total: proposal.ops.length,
        })
      }
      try {
        await record.mutateAsync({
          messageId: ref.messageId,
          toolCallId: ref.call.id,
          body: {
            decision: AssistantProposalDecision.APPLIED,
            appliedOpIds: result.appliedOpIds,
            draftRevision: saved.draftRevision ?? 0,
          },
        })
      } catch (error) {
        message.warning(`草稿已保存，但没有记录提案结果：${getErrorMessage(error)}`)
      }
    } finally {
      setBusyKey(undefined)
    }
  }

  const dismiss = async (ref: ProposalRef): Promise<void> => {
    if (busyKey) return
    setBusyKey(refKey(ref))
    try {
      await record.mutateAsync({
        messageId: ref.messageId,
        toolCallId: ref.call.id,
        body: {
          decision: AssistantProposalDecision.DISMISSED,
          appliedOpIds: [],
          draftRevision: latest().draftRevision ?? 0,
        },
      })
      if (reviewing && refKey(reviewing) === refKey(ref)) close()
    } catch (error) {
      message.error(`放弃失败：${getErrorMessage(error)}`)
    } finally {
      setBusyKey(undefined)
    }
  }

  const undo = async (): Promise<void> => {
    if (!lastApplied || restoreMutation.isPending) return
    const current = latest()
    try {
      await restoreMutation.mutateAsync({
        id: current.id,
        revision: lastApplied.previous,
        body: { attempt: current.attempt, draftRevision: lastApplied.revision },
      })
      draft.reset()
      draft.follow()
      setApplied(undefined)
      message.success(`已撤销，草稿恢复到版本 ${lastApplied.previous}`)
    } catch (error) {
      reportError(error)
    }
  }

  return {
    reviewing,
    selected,
    overrides,
    busyKey,
    blockedReason: modified ? undefined : blockedReason,
    lastApplied,
    undoing: restoreMutation.isPending,
    open,
    close,
    toggle: (opId, checked) =>
      setSelected(prev => {
        const next = new Set(prev)
        if (checked) next.add(opId)
        else next.delete(opId)
        return next
      }),
    override: (opId, useProposal) => {
      setOverrides(prev => {
        const next = new Set(prev)
        if (useProposal) next.add(opId)
        else next.delete(opId)
        return next
      })
      setSelected(prev => {
        const next = new Set(prev)
        if (useProposal) next.add(opId)
        else next.delete(opId)
        return next
      })
    },
    apply,
    dismiss,
    undo,
    clearApplied: () => setApplied(undefined),
  }
}
