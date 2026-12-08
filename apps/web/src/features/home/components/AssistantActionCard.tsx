/**
 * @file 助手建议操作卡片
 * @description 渲染首页 Agent 附带的建议操作（新回答只附带 L0 跳转，L1/L2 卡片只出现在旧消息中）：L0 只读跳转渲染为轻量跳转按钮；L1/L2 可执行操作渲染为带风险标签、参数摘要、推荐依据与确认执行按钮的动作卡片（L2 知识库变更带 Popconfirm 二次确认，已执行操作展示持久化结果摘要）。
 */
import {
  ArrowRightOutlined,
  CheckCircleFilled,
  ExclamationCircleOutlined,
  PlayCircleOutlined,
} from '@ant-design/icons'
import {
  APP_SECTION_LABELS,
  AppSection,
  type AssistantAction,
  AssistantActionExecutionStatus,
  AssistantActionType,
  type ExecutableAssistantAction,
} from '@knowframe/shared'
import { Button, Flex, Popconfirm, Tag, Typography, theme } from 'antd'
import { describeExecutableAction } from '../home-charts'

interface AssistantActionCardProps {
  action: AssistantAction
  executing: boolean
  onNavigate: (section: AppSection) => void
  onExecute: (action: ExecutableAssistantAction) => void
}

function targetSectionOf(action: ExecutableAssistantAction): AppSection {
  switch (action.type) {
    case AssistantActionType.COLLECT_NEWS:
    case AssistantActionType.COLLECT_SOCIAL:
    case AssistantActionType.RETRY_COLLECTION_REVIEW:
      return AppSection.INTEL
    case AssistantActionType.DECIDE_CANDIDATE:
      return AppSection.KNOWLEDGE_APPROVALS
    case AssistantActionType.DRAFT_VIDEO_SCRIPT:
      return AppSection.VIDEO_STUDIO
  }
}

export function AssistantActionCard({
  action,
  executing,
  onNavigate,
  onExecute,
}: AssistantActionCardProps): React.JSX.Element {
  const { token } = theme.useToken()

  if (action.type === AssistantActionType.NAVIGATE) {
    return (
      <Button
        size="small"
        icon={<ArrowRightOutlined />}
        aria-label={`${action.label}（前往${APP_SECTION_LABELS[action.section]}）`}
        onClick={() => onNavigate(action.section)}
      >
        {action.label}
      </Button>
    )
  }

  const meta = describeExecutableAction(action)
  const { execution } = action
  const succeeded = execution.status === AssistantActionExecutionStatus.SUCCEEDED
  const failed = execution.status === AssistantActionExecutionStatus.FAILED
  const buttonText = failed ? '重新确认执行' : '确认执行'

  const triggerButton = (
    <Button
      type="primary"
      size="small"
      icon={<PlayCircleOutlined />}
      loading={executing}
      aria-label={`${buttonText} ${action.label}（${meta.parameterSummary}）`}
      onClick={meta.needsPopconfirm ? undefined : () => onExecute(action)}
    >
      {buttonText}
    </Button>
  )

  return (
    <div
      style={{
        width: '100%',
        padding: '8px 10px',
        borderRadius: token.borderRadius,
        background: token.colorBgContainer,
        border: `1px solid ${token.colorBorderSecondary}`,
      }}
    >
      <Flex vertical gap={6}>
        <Flex justify="space-between" align="center" gap={8} wrap>
          <Flex align="center" gap={6} wrap>
            <Tag color={meta.tierColor} style={{ marginInlineEnd: 0 }}>
              {meta.tierLabel}
            </Tag>
            <Typography.Text strong>{action.label}</Typography.Text>
          </Flex>
          {succeeded && (
            <Tag icon={<CheckCircleFilled />} color="success" style={{ marginInlineEnd: 0 }}>
              已执行
            </Tag>
          )}
          {failed && (
            <Tag icon={<ExclamationCircleOutlined />} color="error" style={{ marginInlineEnd: 0 }}>
              执行失败
            </Tag>
          )}
        </Flex>
        <Typography.Text style={{ fontSize: 12 }}>{meta.parameterSummary}</Typography.Text>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          依据：{action.reason}
        </Typography.Text>
        {execution.resultSummary && (
          <Typography.Text
            type={succeeded ? 'success' : 'danger'}
            style={{ fontSize: 12 }}
          >
            {execution.resultSummary}
          </Typography.Text>
        )}
        <Flex justify="flex-end" align="center" gap={8}>
          <Button
            size="small"
            type="link"
            onClick={() => onNavigate(targetSectionOf(action))}
          >
            前往{APP_SECTION_LABELS[targetSectionOf(action)]}
          </Button>
          {!succeeded &&
            (meta.needsPopconfirm ? (
              <Popconfirm
                title="确认写入知识库审批结论？"
                description={meta.parameterSummary}
                okText="确认执行"
                cancelText="取消"
                onConfirm={() => onExecute(action)}
              >
                {triggerButton}
              </Popconfirm>
            ) : (
              triggerButton
            ))}
        </Flex>
      </Flex>
    </div>
  )
}
