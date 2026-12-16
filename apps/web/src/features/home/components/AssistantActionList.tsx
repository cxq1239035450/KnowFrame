/**
 * @file 首页回答下方的操作区
 * @description 首页助手回答完成后展示的跳转按钮，以及旧消息中仍可确认执行的 L1/L2 建议操作卡片。
 */
import {
  type AppSection,
  type AssistantMessage,
  AssistantActionType,
  type ExecutableAssistantAction,
} from '@knowframe/shared'
import { Flex } from 'antd'
import { AssistantActionCard } from './AssistantActionCard'

interface AssistantActionListProps {
  message: AssistantMessage
  /** 当前正在执行的动作键 `${messageId}:${index}` */
  executingActionKey: string | undefined
  onNavigate: (section: AppSection) => void
  onExecuteAction: (
    messageId: string,
    actionIndex: number,
    action: ExecutableAssistantAction,
  ) => void
}

export function AssistantActionList({
  message,
  executingActionKey,
  onNavigate,
  onExecuteAction,
}: AssistantActionListProps): React.JSX.Element | null {
  if (message.actions.length === 0) return null
  const indexed = message.actions.map((action, index) => ({ action, index }))
  const navActions = indexed.filter(item => item.action.type === AssistantActionType.NAVIGATE)
  const execActions = indexed.filter(item => item.action.type !== AssistantActionType.NAVIGATE)

  return (
    <Flex vertical gap={8}>
      {execActions.map(({ action, index }) => (
        <AssistantActionCard
          key={`${action.type}-${index}`}
          action={action}
          executing={executingActionKey === `${message.id}:${index}`}
          onNavigate={onNavigate}
          onExecute={executable => onExecuteAction(message.id, index, executable)}
        />
      ))}
      {navActions.length > 0 && (
        <Flex gap={8} wrap>
          {navActions.map(({ action, index }) => (
            <AssistantActionCard
              key={`${action.type}-${index}`}
              action={action}
              executing={false}
              onNavigate={onNavigate}
              onExecute={() => undefined}
            />
          ))}
        </Flex>
      )}
    </Flex>
  )
}
