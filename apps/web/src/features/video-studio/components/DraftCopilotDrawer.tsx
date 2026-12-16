/**
 * @file 创作助手抽屉
 * @description 视频生成页右侧的创作助手：打开本任务唯一的助手会话，展示对话、工具轨迹与推荐问题。助手只读取已保存的草稿，所以发送前先保存分镜页未保存的修改（不能保存时照常发送并提醒）；助手的修改以提案卡片出现，由用户在分镜中审阅、勾选并应用（或放弃），助手自己不修改草稿。调用方可传入预填问题（每个新的 seed 填入输入框一次，由用户确认后发送）。
 */
import { RobotOutlined } from '@ant-design/icons'
import type { VideoGeneration } from '@knowframe/shared'
import { Alert, App, Button, Drawer, Flex, Spin, Tag, Typography } from 'antd'
import { useState } from 'react'
import { findRetryableReply, hasPendingReply } from '@/components/assistant/assistant-tools'
import { ChatComposer } from '@/components/assistant/ChatComposer'
import { ChatMessages } from '@/components/assistant/ChatMessages'
import { getErrorMessage } from '@/lib/request'
import {
  useDraftCopilotConversation,
  useRetryDraftCopilotMessage,
  useSendDraftCopilotMessage,
} from '../api/draft-copilot.api'
import { copilotPlaceholder, copilotPreflight, DRAFT_COPILOT_SUGGESTIONS } from '../draft-copilot'
import type { DraftProposalActions } from '../hooks/useDraftProposals'
import { ProposalCard } from './ProposalCard'

export interface CopilotSeed {
  text: string
  /** 每次请求预填都换一个 id，同样的问题也会重新填入 */
  id: number
}

interface Props {
  generation: VideoGeneration
  seed?: CopilotSeed
  open: boolean
  onClose: () => void
  /** 分镜页有未保存的内容修改 */
  modified: boolean
  /** 当前修改不能保存的原因 */
  saveBlockedReason: string | undefined
  /** 保存草稿，返回是否成功 */
  onSave: () => Promise<boolean>
  proposals: DraftProposalActions
}

export function DraftCopilotDrawer({
  generation,
  seed,
  open,
  onClose,
  modified,
  saveBlockedReason,
  onSave,
  proposals,
}: Props): React.JSX.Element {
  const { message } = App.useApp()
  const conversation = useDraftCopilotConversation(generation.id, open)
  const send = useSendDraftCopilotMessage(generation.id)
  const retry = useRetryDraftCopilotMessage(generation.id)
  const [text, setText] = useState(seed?.text ?? '')
  const [seedId, setSeedId] = useState(seed?.id)
  if (seed && seed.id !== seedId) {
    setSeedId(seed.id)
    setText(seed.text)
  }
  const [saving, setSaving] = useState(false)
  const messages = conversation.data?.messages
  const pending = hasPendingReply(messages)

  const handleSend = async (content: string): Promise<boolean> => {
    const conversationId = conversation.data?.id
    if (!conversationId) return false
    const step = copilotPreflight({ modified, saveBlockedReason })
    if (step.kind === 'save') {
      setSaving(true)
      const saved = await onSave().finally(() => setSaving(false))
      if (!saved) return false
    } else if (step.kind === 'unsaved') {
      message.warning(`当前修改没有保存（${step.reason}），助手会按已保存的草稿回答。`)
    }
    try {
      await send.mutateAsync({ conversationId, content })
      return true
    } catch (error) {
      message.error(`发送失败：${getErrorMessage(error)}`)
      return false
    }
  }

  const renderThread = (): React.JSX.Element => {
    if (conversation.isPending) return <Spin style={{ margin: 'auto' }} />
    if (conversation.isError) {
      return (
        <Alert
          type="error"
          showIcon
          title="创作助手打开失败"
          description={getErrorMessage(conversation.error)}
          action={
            <Button size="small" onClick={() => void conversation.refetch()}>
              重试
            </Button>
          }
        />
      )
    }
    if (conversation.data.messages.length === 0) {
      return (
        <Flex vertical gap={8}>
          <Typography.Text type="secondary">
            可以问我这个任务的脚本、分镜、图片、审核意见和生成预估，也可以让我提出修改，例如：
          </Typography.Text>
          {DRAFT_COPILOT_SUGGESTIONS.map(question => (
            <Button
              key={question}
              disabled={send.isPending || saving}
              style={{ justifyContent: 'flex-start' }}
              onClick={() => void handleSend(question)}
            >
              {question}
            </Button>
          ))}
        </Flex>
      )
    }
    return (
      <ChatMessages
        messages={conversation.data.messages}
        retryableId={findRetryableReply(conversation.data.messages)?.id}
        retryingId={retry.isPending ? retry.variables : undefined}
        confirming={undefined}
        runningHint="创作助手正在查看草稿、图片与审核意见…"
        onRetry={messageId =>
          retry.mutate(messageId, {
            onError: error => message.error(`重新回答失败：${getErrorMessage(error)}`),
          })
        }
        onDecideToolCall={() => undefined}
        renderProposal={(reply, call) => (
          <ProposalCard
            generation={generation}
            message={reply}
            call={call}
            actions={proposals}
            modified={modified}
          />
        )}
      />
    )
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size={460}
      mask={false}
      title={
        <Flex align="center" gap={8} wrap>
          <RobotOutlined />
          <span>创作助手</span>
          <Tag style={{ marginInlineEnd: 0 }}>草稿版本 {generation.draftRevision ?? 0}</Tag>
          {modified && (
            <Tag color="warning" style={{ marginInlineEnd: 0 }}>
              有未保存的修改
            </Tag>
          )}
        </Flex>
      }
      styles={{ body: { display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 12 } }}
    >
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>{renderThread()}</div>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        助手按已保存的草稿回答，发送前会先保存未保存的修改。助手提出的修改需要你在分镜中审阅并应用，应用后可撤销。
      </Typography.Text>
      <ChatComposer
        value={text}
        onChange={setText}
        label="向创作助手提问"
        disabled={pending || !conversation.data}
        sending={send.isPending || saving}
        placeholder={copilotPlaceholder({ pending, saving })}
        onSend={handleSend}
      />
    </Drawer>
  )
}
