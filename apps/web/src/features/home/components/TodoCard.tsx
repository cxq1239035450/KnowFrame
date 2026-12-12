/**
 * @file 待处理事项卡片
 * @description 按紧急程度列出待办，可交给助手或前往对应功能处理。标题不截断，长列表在卡片内部滚动。
 */
import { CheckCircleOutlined, RobotOutlined } from '@ant-design/icons'
import { APP_SECTION_LABELS, type DashboardTodo } from '@knowframe/shared'
import { Badge, Button, Card, Flex, Tag, Tooltip, Typography, theme } from 'antd'
import { useNavigate } from 'react-router'
import { sectionPath, TODO_LEVEL_META, todoPrompt } from '../home'

interface TodoCardProps {
  todos: readonly DashboardTodo[]
  onAskAgent: (prompt: string) => void
}

export function TodoCard({ todos, onAskAgent }: TodoCardProps): React.JSX.Element {
  const navigate = useNavigate()
  const { token } = theme.useToken()
  const hasTodos = todos.length > 0
  return (
    <Card
      size="small"
      className="home-todo"
      title={
        <Flex align="center" gap={8}>
          <span>待处理事项</span>
          {hasTodos && <Badge count={todos.length} color={token.colorWarning} />}
        </Flex>
      }
      styles={{
        body: { overflowY: 'auto', minHeight: 0 },
      }}
    >
      {hasTodos ? (
        <Flex vertical>
          {todos.map(todo => (
            <Flex key={todo.key} className="home-todo-row" vertical gap={6}>
              <Flex align="flex-start" gap={8}>
                <Tag color={TODO_LEVEL_META[todo.level].color} style={{ marginInlineEnd: 0 }}>
                  {TODO_LEVEL_META[todo.level].label}
                </Tag>
                <Typography.Text style={{ flex: 1 }}>{todo.label}</Typography.Text>
              </Flex>
              <Flex align="center" justify="space-between" gap={4}>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {APP_SECTION_LABELS[todo.section]}
                </Typography.Text>
                <Flex>
                  <Tooltip title="在当前对话中请助手查明原因并处理">
                    <Button
                      size="small"
                      type="link"
                      icon={<RobotOutlined />}
                      onClick={() => onAskAgent(todoPrompt(todo))}
                    >
                      交给助手
                    </Button>
                  </Tooltip>
                  <Button
                    size="small"
                    type="link"
                    onClick={() => navigate(sectionPath(todo.section))}
                  >
                    去处理
                  </Button>
                </Flex>
              </Flex>
            </Flex>
          ))}
        </Flex>
      ) : (
        <Flex align="center" gap={8} style={{ padding: '8px 0' }}>
          <CheckCircleOutlined style={{ color: token.colorSuccess }} />
          <Typography.Text type="secondary">暂无待处理事项</Typography.Text>
        </Flex>
      )}
    </Card>
  )
}
