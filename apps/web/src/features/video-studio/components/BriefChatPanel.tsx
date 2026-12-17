/**
 * @file 对话创建的对话区
 * @description 左侧对话：会话打开中、打开失败、空会话时的开场问题，以及消息列表（工具轨迹、失败与中断时重新回答）；输入框上方是图片附件。发送时附带要点卡片的当前内容；“重新开始”新建一个会话并清空要点与图片。
 */
import { RobotOutlined } from '@ant-design/icons'
import { Alert, Button, Flex, Popconfirm, Spin, Typography } from 'antd'
import { useState } from 'react'
import { findRetryableReply } from '@/components/assistant/assistant-tools'
import { ChatComposer } from '@/components/assistant/ChatComposer'
import { ChatMessages } from '@/components/assistant/ChatMessages'
import { getErrorMessage } from '@/lib/request'
import type { BriefChatController } from '../hooks/useBriefChatCreate'
import { VIDEO_BRIEF_CHAT_PROMPTS } from '../video-brief-view'
import { BriefAttachments } from './BriefAttachments'

export function BriefChatPanel({ chat }: { chat: BriefChatController }): React.JSX.Element {
  const [text, setText] = useState('')
  const { conversation } = chat
  const messages = conversation.data?.messages

  const renderThread = (): React.JSX.Element => {
    if (chat.startError) {
      return (
        <Alert
          type="error"
          showIcon
          title="新建对话失败"
          description={chat.startError}
          action={
            <Button size="small" onClick={chat.retryStart}>
              重试
            </Button>
          }
        />
      )
    }
    if (conversation.isError && !conversation.data) {
      return (
        <Alert
          type="error"
          showIcon
          title="对话打开失败"
          description={getErrorMessage(conversation.error)}
          action={
            <Button size="small" onClick={() => void conversation.refetch()}>
              重试
            </Button>
          }
        />
      )
    }
    if (!messages) return <Spin style={{ margin: 'auto', display: 'block' }} />
    if (messages.length === 0) {
      return (
        <Flex vertical gap={8}>
          <Typography.Text type="secondary">
            说说想拍什么，助手会整理成右侧的脚本要点并给出创意方向。可以从这里开始：
          </Typography.Text>
          {VIDEO_BRIEF_CHAT_PROMPTS.map(prompt => (
            <Button
              key={prompt}
              disabled={chat.busy}
              style={{ justifyContent: 'flex-start' }}
              onClick={() => void chat.send(prompt)}
            >
              {prompt}
            </Button>
          ))}
        </Flex>
      )
    }
    return (
      <ChatMessages
        messages={messages}
        retryableId={findRetryableReply(messages)?.id}
        retryingId={chat.retryingId}
        confirming={undefined}
        runningHint="助手正在整理脚本要点与创意方向…"
        onRetry={chat.retry}
        onDecideToolCall={() => undefined}
      />
    )
  }

  return (
    <Flex vertical gap={10} className="brief-chat-panel">
      <Flex align="center" justify="space-between" gap={8}>
        <Typography.Text strong>
          <RobotOutlined /> 和助手聊聊这条视频
        </Typography.Text>
        <Popconfirm
          title="重新开始？"
          description="将新建一个对话，当前要点与图片会清空。"
          okText="重新开始"
          onConfirm={chat.restart}
        >
          <Button size="small" disabled={chat.starting || chat.creating}>
            重新开始
          </Button>
        </Popconfirm>
      </Flex>
      <div className="brief-chat-thread">{renderThread()}</div>
      {chat.imagesLost && (
        <Alert type="warning" showIcon title="图片不会随对话保存，请重新选择产品原图或首帧图。" />
      )}
      <BriefAttachments image={chat.image} firstFrame={chat.firstFrame} disabled={chat.creating} />
      <ChatComposer
        value={text}
        onChange={setText}
        label="向助手描述这条视频"
        disabled={chat.pending || !conversation.data || chat.creating}
        sending={chat.sending}
        placeholder={chat.pending ? '助手正在回答，请稍候…' : '描述产品、受众、平台或想要的效果…'}
        onSend={chat.send}
      />
    </Flex>
  )
}
