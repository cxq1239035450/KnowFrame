/**
 * @file 右侧上下文检视器 · 创作助手页签
 * @description 将创作助手对话内嵌在画布右侧固定检视器中，免去独立浮动抽屉遮挡第 4 列预览：支持预填上下文问题、推荐提问、工具轨迹展示与差异提案弹窗审阅（应用后顶部可一键撤销）。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { Alert, App, Button, Flex, Spin, Typography } from 'antd'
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
import type { CopilotSeed } from '../components/DraftCopilotDrawer'
import { ProposalCard } from '../components/ProposalCard'
import { copilotPlaceholder, DRAFT_COPILOT_SUGGESTIONS } from '../draft-copilot'
import type { DraftProposalActions } from '../hooks/useDraftProposals'

interface Props {
  generation: VideoGeneration
  active: boolean
  seed?: CopilotSeed
  proposals: DraftProposalActions
}

export function InspectorCopilotTab({
  generation,
  active,
  seed,
  proposals,
}: Props): React.JSX.Element {
  const { message } = App.useApp()
  const conversation = useDraftCopilotConversation(generation.id, active)
  const send = useSendDraftCopilotMessage(generation.id)
  const retry = useRetryDraftCopilotMessage(generation.id)
  const [text, setText] = useState(seed?.text ?? '')
  const [seedId, setSeedId] = useState(seed?.id)
  if (seed && seed.id !== seedId) {
    setSeedId(seed.id)
    setText(seed.text)
  }
  const messages = conversation.data?.messages
  const pending = hasPendingReply(messages)

  const handleSend = async (content: string): Promise<boolean> => {
    const conversationId = conversation.data?.id
    if (!conversationId) return false
    try {
      await send.mutateAsync({ conversationId, content })
      return true
    } catch (error) {
      message.error(`发送失败：${getErrorMessage(error)}`)
      return false
    }
  }

  const renderThread = (): React.JSX.Element => {
    if (conversation.isPending) return <Spin style={{ margin: '24px auto' }} />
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
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            可以询问脚本、分镜、参考图、双审建议或让我直接生成修改提案：
          </Typography.Text>
          {DRAFT_COPILOT_SUGGESTIONS.map(question => (
            <Button
              key={question}
              size="small"
              disabled={send.isPending}
              style={{ justifyContent: 'flex-start', height: 'auto', whiteSpace: 'normal', textAlign: 'left', padding: '6px 10px' }}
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
            modified={false}
          />
        )}
      />
    )
  }

  return (
    <div className="kf-inspector-copilot">
      <div className="kf-inspector-copilot__thread">{renderThread()}</div>
      <Typography.Text type="secondary" style={{ fontSize: 11 }}>
        助手基于已保存草稿（v{generation.draftRevision ?? 0}）提出差异提案，审阅应用后可一键撤销。
      </Typography.Text>
      <ChatComposer
        value={text}
        onChange={setText}
        label="向创作助手提问"
        disabled={pending || !conversation.data}
        sending={send.isPending}
        placeholder={copilotPlaceholder({ pending, saving: false })}
        onSend={handleSend}
      />
    </div>
  )
}
