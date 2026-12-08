/**
 * @file Agent 对话输入框
 * @description 输入问题并发送：Enter 发送、Shift+Enter 换行（兼容 Safari 输入法组字 keyCode 229 防止回车选词误发送）；发送成功后清空，失败时保留内容。上一条回答未完成时禁用。
 */
import { SendOutlined } from '@ant-design/icons'
import { ASSISTANT_MESSAGE_MAX_CHARS } from '@knowframe/shared'
import { Button, Flex, Input } from 'antd'
import { useId, useState } from 'react'

interface ChatComposerProps {
  disabled: boolean
  sending: boolean
  placeholder: string
  /** 返回是否发送成功 */
  onSend: (content: string) => Promise<boolean>
}

export function ChatComposer({
  disabled,
  sending,
  placeholder,
  onSend,
}: ChatComposerProps): React.JSX.Element {
  const [value, setValue] = useState('')
  const inputId = `assistant-chat-input-${useId().replace(/:/g, '')}`
  const content = value.trim()
  const blocked = disabled || sending || content.length === 0

  const submit = async (): Promise<void> => {
    if (blocked) return
    if (await onSend(content)) setValue('')
  }

  return (
    <form
      onSubmit={event => {
        event.preventDefault()
        void submit()
      }}
    >
      <label
        htmlFor={inputId}
        style={{
          position: 'absolute',
          width: 1,
          height: 1,
          padding: 0,
          margin: -1,
          overflow: 'hidden',
          clipPath: 'inset(50%)',
          whiteSpace: 'nowrap',
          border: 0,
        }}
      >
        向首页 Agent 提问
      </label>
      <Flex gap={8} align="flex-end">
        <Input.TextArea
          id={inputId}
          value={value}
          onChange={event => setValue(event.target.value)}
          onKeyDown={event => {
            if (event.key !== 'Enter' || event.shiftKey) return
            event.preventDefault()
            // 同时检查 isComposing 与 keyCode === 229，兼容 Safari 中文输入法回车上屏时序
            if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
            void submit()
          }}
          placeholder={placeholder}
          autoSize={{ minRows: 1, maxRows: 6 }}
          maxLength={ASSISTANT_MESSAGE_MAX_CHARS}
          disabled={disabled}
        />
        <Button
          type="primary"
          htmlType="submit"
          icon={<SendOutlined />}
          loading={sending}
          disabled={blocked}
        >
          发送
        </Button>
      </Flex>
    </form>
  )
}
