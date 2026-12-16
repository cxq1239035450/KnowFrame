/**
 * @file Agent 对话面板
 * @description 组织欢迎页、历史会话、消息与输入区，处理发送、重试、模板填充和待确认操作。外部待办或图表问题直接发送。
 */
import { PlusOutlined, RobotOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Flex, Spin, Typography } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import {
  useAssistantConversation,
  useCreateAssistantConversation,
  useSendAssistantMessage,
} from '../api/assistant.api'
import {
  findRetryableReply,
  hasPendingReply,
  hasPendingTickets,
  isTextConfirmable,
} from '@/components/assistant/assistant-tools'
import {
  hasPlaceholder,
  nextPlaceholderRange,
  type TextRange,
} from '@/components/assistant/chat-placeholder'
import { type ChatInputRef, ChatComposer } from '@/components/assistant/ChatComposer'
import { ChatMessages } from '@/components/assistant/ChatMessages'
import type { TaskShortcut } from '../assistant-shortcuts'
import { useAssistantActions } from '../hooks/useAssistantActions'
import { useConversationParam } from '../hooks/useConversationParam'
import { AssistantActionList } from './AssistantActionList'
import { AssistantWelcome } from './AssistantWelcome'
import { ConversationList } from './ConversationList'
import { TaskShortcutBar } from './TaskShortcutBar'

export interface ExternalPromptTrigger {
  seq: number
  content: string
}

export function AssistantPanel({
  externalPrompt,
}: {
  externalPrompt?: ExternalPromptTrigger | null
}): React.JSX.Element {
  const { message } = App.useApp()
  const [conversationId, setConversationId] = useConversationParam()
  const detail = useAssistantConversation(conversationId)
  const create = useCreateAssistantConversation()
  const send = useSendAssistantMessage()
  const actions = useAssistantActions(conversationId)
  const handledSeq = useRef(0)
  const inputRef = useRef<ChatInputRef>(null)
  const [draft, setDraft] = useState('')
  const [selection, setSelection] = useState<TextRange | null>(null)

  const messages = conversationId ? detail.data?.messages : undefined
  const pending = hasPendingReply(messages)
  const awaitingConfirm = hasPendingTickets(messages)
  const textConfirmable = isTextConfirmable(messages?.at(-1))
  const sending = create.isPending || send.isPending

  const handleSend = async (content: string): Promise<boolean> => {
    try {
      if (conversationId) {
        await send.mutateAsync({ conversationId, content })
      } else {
        const created = await create.mutateAsync(content)
        setConversationId(created.id)
      }
      return true
    } catch (error) {
      message.error(`发送失败：${getErrorMessage(error)}`)
      return false
    }
  }

  useEffect(() => {
    if (!externalPrompt || externalPrompt.seq === handledSeq.current) return
    if (pending || sending) {
      message.warning('当前会话还有回答在进行中，请稍候再试')
      handledSeq.current = externalPrompt.seq
      return
    }
    handledSeq.current = externalPrompt.seq
    void handleSend(externalPrompt.content)
  })

  // 选区要等输入框按新内容提交到 DOM 后才能设置；每次选择都生成新对象，重复选同一模板也会生效
  useEffect(() => {
    if (!selection) return
    const input = inputRef.current?.resizableTextArea?.textArea
    input?.focus()
    input?.setSelectionRange(selection.start, selection.end)
  }, [selection])

  const pickShortcut = (shortcut: TaskShortcut): void => {
    const text = shortcut.template
    setDraft(text)
    setSelection(nextPlaceholderRange(text) ?? { start: text.length, end: text.length })
  }

  const renderThread = (): React.JSX.Element => {
    if (!conversationId) {
      return (
        <AssistantWelcome
          disabled={sending}
          onPick={pickShortcut}
          onAsk={question => void handleSend(question)}
        />
      )
    }
    if (detail.isPending) return <Spin style={{ margin: 'auto' }} />
    if (detail.isError) {
      return (
        <Alert
          type="error"
          showIcon
          title="会话加载失败"
          description={getErrorMessage(detail.error)}
          action={
            <Button size="small" onClick={() => setConversationId(undefined)}>
              新对话
            </Button>
          }
        />
      )
    }
    return (
      <ChatMessages
        messages={detail.data.messages}
        retryableId={findRetryableReply(detail.data.messages)?.id}
        retryingId={actions.retryingId}
        confirming={actions.confirming}
        runningHint="Agent 正在核对看板、双审状态与知识库，可能需要几分钟…"
        onRetry={actions.onRetry}
        onNavigate={actions.onNavigate}
        onDecideToolCall={actions.onDecideToolCall}
        renderExtra={item => (
          <AssistantActionList
            message={item}
            executingActionKey={actions.executingActionKey}
            onNavigate={actions.onNavigate}
            onExecuteAction={actions.onExecuteAction}
          />
        )}
      />
    )
  }

  return (
    <Card
      size="small"
      title={
        <Flex align="center" gap={8}>
          <RobotOutlined className="home-assistant-icon" />
          <Typography.Text strong ellipsis={{ tooltip: detail.data?.title }}>
            {detail.data?.title || 'AI 运营助手'}
          </Typography.Text>
        </Flex>
      }
      extra={
        <Flex align="center" gap={6}>
          <ConversationList activeId={conversationId} onSelect={setConversationId} />
          <Button
            icon={<PlusOutlined />}
            disabled={!conversationId}
            onClick={() => setConversationId(undefined)}
          >
            新对话
          </Button>
        </Flex>
      }
      className="home-chat"
    >
      <div className="home-thread" key={conversationId ?? 'welcome'}>
        {renderThread()}
      </div>
      <Flex vertical gap={6} className="home-composer-wrap">
        {conversationId && <TaskShortcutBar disabled={sending} onPick={pickShortcut} />}
        {hasPlaceholder(draft) && (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            补全【】内的参数，按 Tab 跳到下一处
          </Typography.Text>
        )}
        <ChatComposer
          value={draft}
          onChange={setDraft}
          inputRef={inputRef}
          label="向首页 Agent 提问"
          disabled={pending || (Boolean(conversationId) && !detail.data)}
          sending={sending}
          placeholder={
            pending
              ? 'Agent 正在核对数据并回答，请稍候…'
              : awaitingConfirm
                ? textConfirmable
                  ? '回复“确认执行”执行待确认操作，回复“取消”放弃；也可以继续提问'
                  : '请点击卡片上的“确认执行”逐张确认，回复“取消”全部放弃；也可以继续提问'
                : '输入问题，或描述你想完成的任务…'
          }
          onSend={handleSend}
        />
      </Flex>
    </Card>
  )
}
