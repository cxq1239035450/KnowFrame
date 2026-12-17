/**
 * @file 对话创建脚本控制器
 * @description 维护新建脚本会话（会话 id 按企业存在当前标签页，重新打开时继续；会话丢失或已转为任务会话时新建）、要点卡片的本地状态与图片附件。图片文件只留在浏览器，是否已附图按本地文件计算；卡片修改延迟保存，发送消息时附带当前要点；回答结束后以会话详情中的要点为准。创建时按要点校验结果组装请求创建任务，再把会话转为任务的创作助手会话（转换失败只提醒，不阻止进入新任务）。
 */
import {
  type AssistantConversationDetail,
  AssistantConversationScope,
  EMPTY_VIDEO_BRIEF_STATE,
  validateVideoBrief,
  type VideoBriefFieldKey,
  type VideoBriefState,
  type VideoBriefValidation,
  type VideoGeneration,
} from '@knowframe/shared'
import type { UseQueryResult } from '@tanstack/react-query'
import { App } from 'antd'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { hasPendingReply } from '@/components/assistant/assistant-tools'
import { getErrorMessage } from '@/lib/request'
import { useWorkspace, useWorkspaceReady } from '@/lib/workspace-context'
import {
  isLostConversation,
  useConvertVideoBriefConversation,
  useRetryVideoBriefMessage,
  useSaveVideoBrief,
  useSendVideoBriefMessage,
  useStartVideoBriefConversation,
  useVideoBriefConversation,
} from '../api/video-brief-chat.api'
import { useCreateVideoGeneration } from '../api/video-studio.api'
import {
  buildBriefFormData,
  loadBriefConversationId,
  saveBriefConversationId,
  setBriefField,
  toggleBriefDirection,
} from '../video-brief-view'
import { usePreparedImage, type PreparedImageState } from './usePreparedImage'

const SAVE_DELAY_MS = 600

export interface BriefChatController {
  conversation: UseQueryResult<AssistantConversationDetail>
  starting: boolean
  startError: string | undefined
  retryStart: () => void
  /** 要点卡片的当前内容（已附图片按本地文件计算） */
  brief: VideoBriefState
  /** 回答进行中或消息发送中，卡片暂不可编辑 */
  busy: boolean
  pending: boolean
  sending: boolean
  image: PreparedImageState
  firstFrame: PreparedImageState
  /** 会话记录过图片，但刷新后文件已不在浏览器中 */
  imagesLost: boolean
  validation: VideoBriefValidation
  creating: boolean
  retryingId: string | undefined
  send: (content: string) => Promise<boolean>
  retry: (messageId: string) => void
  change: (key: VideoBriefFieldKey, value: unknown) => void
  selectDirection: (id: string) => void
  restart: () => void
  create: () => Promise<void>
}

export function useBriefChatCreate(
  onCreated: (generation: VideoGeneration) => void,
): BriefChatController {
  const { current } = useWorkspace()
  const ready = useWorkspaceReady()
  const { message } = App.useApp()
  const [conversationId, setConversationId] = useState(loadBriefConversationId)
  const conversation = useVideoBriefConversation(conversationId)
  const {
    mutate: startConversation,
    isPending: starting,
    error: startError,
  } = useStartVideoBriefConversation()
  const sendMessage = useSendVideoBriefMessage()
  const retryMessage = useRetryVideoBriefMessage()
  const { mutate: saveBrief } = useSaveVideoBrief()
  const convert = useConvertVideoBriefConversation()
  const createGeneration = useCreateVideoGeneration()
  const image = usePreparedImage()
  const firstFrame = usePreparedImage()
  const [localBrief, setLocalBrief] = useState<VideoBriefState>(EMPTY_VIDEO_BRIEF_STATE)
  const [syncedKey, setSyncedKey] = useState<string>()
  const [seen, setSeen] = useState<{ id: string; pending: boolean }>()
  const [imagesLost, setImagesLost] = useState(false)
  const startRequested = useRef(false)
  const createLock = useRef(false)

  const data = conversation.data
  const pending = hasPendingReply(data?.messages)
  const adopt = (state: VideoBriefState): void => {
    setLocalBrief(state)
    setSyncedKey(JSON.stringify(state))
  }
  // 首次读到会话或回答刚结束时采用服务端要点：回答中的工具会在服务端改写要点。
  // 重新打开时缓存里可能是旧要点，等这次读取完成后再采用。
  const first = data !== undefined && seen?.id !== data.id
  if (data && !(first && conversation.isFetching) && (first || seen?.pending !== pending)) {
    setSeen({ id: data.id, pending })
    if (first || (seen?.pending === true && !pending)) {
      const server = data.brief ?? EMPTY_VIDEO_BRIEF_STATE
      adopt(server)
      if (first) setImagesLost(server.hasImage || server.hasFirstFrame)
    }
  }

  const brief = useMemo(
    () => ({
      ...localBrief,
      hasImage: Boolean(image.image),
      hasFirstFrame: Boolean(firstFrame.image),
    }),
    [localBrief, image.image, firstFrame.image],
  )

  const begin = useCallback(() => {
    startRequested.current = true
    startConversation(
      {},
      {
        onSuccess: detail => {
          startRequested.current = false
          saveBriefConversationId(detail.id)
          setConversationId(detail.id)
        },
      },
    )
  }, [startConversation])

  const lost =
    isLostConversation(conversation.error) ||
    (data !== undefined && data.scope !== AssistantConversationScope.VIDEO_BRIEF)
  useEffect(() => {
    if (lost) saveBriefConversationId(undefined)
    if ((conversationId && !lost) || startRequested.current) return
    begin()
  }, [conversationId, lost, begin])

  const sending = sendMessage.isPending
  const busy = pending || sending
  const activeId = data && !lost ? data.id : undefined
  useEffect(() => {
    if (!activeId || busy || syncedKey === undefined) return
    const key = JSON.stringify(brief)
    if (key === syncedKey) return
    const timer = window.setTimeout(() => {
      saveBrief(
        { conversationId: activeId, brief },
        {
          onSuccess: () => setSyncedKey(key),
          onError: error => message.warning(`脚本要点保存失败：${getErrorMessage(error)}`),
        },
      )
    }, SAVE_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [activeId, busy, brief, syncedKey, saveBrief, message])

  const send = async (content: string): Promise<boolean> => {
    if (!activeId) return false
    try {
      const detail = await sendMessage.mutateAsync({ conversationId: activeId, content, brief })
      setSyncedKey(JSON.stringify(brief))
      if (!hasPendingReply(detail.messages) && detail.brief) adopt(detail.brief)
      return true
    } catch (error) {
      message.error(`发送失败：${getErrorMessage(error)}`)
      return false
    }
  }

  const restart = (): void => {
    saveBriefConversationId(undefined)
    image.clear()
    firstFrame.clear()
    setImagesLost(false)
    setLocalBrief(EMPTY_VIDEO_BRIEF_STATE)
    setSyncedKey(undefined)
    setConversationId(undefined)
    begin()
  }

  const validation = useMemo(() => validateVideoBrief(brief), [brief])
  const blocked = !ready || !activeId || busy || image.preparing || firstFrame.preparing
  const create = async (): Promise<void> => {
    if (!validation.ok || blocked || createLock.current || !activeId) return
    createLock.current = true
    let generation: VideoGeneration
    try {
      generation = await createGeneration.mutateAsync(
        buildBriefFormData(validation.request, {
          enterpriseProfileId: current.id,
          image: image.image,
          firstFrame: firstFrame.image,
        }),
      )
    } catch (error) {
      createLock.current = false
      message.error(`创建失败：${getErrorMessage(error)}`)
      return
    }
    try {
      await convert.mutateAsync({ conversationId: activeId, generationId: generation.id })
    } catch (error) {
      message.warning(`任务已创建，但对话未能转入任务的创作助手：${getErrorMessage(error)}`)
    }
    saveBriefConversationId(undefined)
    message.success('已提交，正在生成脚本与提示词')
    onCreated(generation)
  }

  return {
    conversation,
    starting,
    startError: startError ? getErrorMessage(startError) : undefined,
    retryStart: begin,
    brief,
    busy,
    pending,
    sending,
    image,
    firstFrame,
    imagesLost: imagesLost && !image.image && !firstFrame.image,
    validation,
    creating: createGeneration.isPending || convert.isPending,
    retryingId: retryMessage.isPending ? retryMessage.variables : undefined,
    send,
    retry: messageId =>
      retryMessage.mutate(messageId, {
        onError: error => message.error(`重新回答失败：${getErrorMessage(error)}`),
      }),
    change: (key, value) => setLocalBrief(state => setBriefField(state, key, value)),
    selectDirection: id => setLocalBrief(state => toggleBriefDirection(state, id)),
    restart,
    create,
  }
}
