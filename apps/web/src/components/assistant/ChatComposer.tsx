/**
 * @file Agent 对话输入框
 * @description 首页助手与创作助手共用的输入框，输入问题并发送：Enter 发送、Shift+Enter 换行（兼容 Safari 输入法组字 keyCode 229 防止回车选词误发送），Tab 选中下一个待填写的【…】参数；内容由父组件持有（派发任务模板会填入），发送成功后清空，失败时保留内容。上一条回答未完成时禁用。
 */
import { SendOutlined } from '@ant-design/icons'
import { ASSISTANT_MESSAGE_MAX_CHARS } from '@knowframe/shared'
import { Button, Flex, type GetRef, Input } from 'antd'
import { type Ref, useId } from 'react'
import { nextPlaceholderRange } from './chat-placeholder'
import './assistant-chat.css'

export type ChatInputRef = GetRef<typeof Input.TextArea>

interface ChatComposerProps {
  value: string
  onChange: (value: string) => void
  disabled: boolean
  sending: boolean
  placeholder: string
  /** 读屏用的输入框名称 */
  label?: string
  inputRef?: Ref<ChatInputRef>
  /** 返回是否发送成功 */
  onSend: (content: string) => Promise<boolean>
}

export function ChatComposer({
  value,
  onChange,
  disabled,
  sending,
  placeholder,
  label = '向 Agent 提问',
  inputRef,
  onSend,
}: ChatComposerProps): React.JSX.Element {
  const inputId = `assistant-chat-input-${useId().replace(/:/g, '')}`
  const content = value.trim()
  const blocked = disabled || sending || content.length === 0

  const submit = async (): Promise<void> => {
    if (blocked) return
    if (await onSend(content)) onChange('')
  }

  return (
    <form
      className="assistant-composer"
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
        {label}
      </label>

      <Input.TextArea
        variant="borderless"
        id={inputId}
        ref={inputRef}
        value={value}
        onChange={event => onChange(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Tab' && !event.shiftKey) {
            const target = event.currentTarget
            const range =
              nextPlaceholderRange(target.value, target.selectionEnd) ??
              nextPlaceholderRange(target.value)
            if (!range) return
            event.preventDefault()
            target.setSelectionRange(range.start, range.end)
            return
          }
          if (event.key !== 'Enter' || event.shiftKey) return
          event.preventDefault()
          // 同时检查 isComposing 与 keyCode === 229，兼容 Safari 中文输入法回车上屏时序
          if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
          void submit()
        }}
        placeholder={placeholder}
        autoSize={{ minRows: 2, maxRows: 8 }}
        maxLength={ASSISTANT_MESSAGE_MAX_CHARS}
        disabled={disabled}
      />
      <Flex gap={8} align="center" justify="space-between" className="assistant-send-row">
        <span className="assistant-input-help">Enter 发送，Shift + Enter 换行</span>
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
