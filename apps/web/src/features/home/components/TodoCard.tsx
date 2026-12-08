/**
 * @file 待处理事项卡片
 * @description 按紧急程度列出各模块需要处理的事项（失败、待审批、待渲染等），点击“去处理”进入对应功能页；没有事项时给出提示。
 */
import { CheckCircleOutlined } from '@ant-design/icons'
import type { DashboardTodo } from '@knowframe/shared'
import { Button, Card, Flex, Tag, Typography, theme } from 'antd'
import { useNavigate } from 'react-router'
import { sectionPath, TODO_LEVEL_META } from '../home'
import { SectionTag } from './SectionTag'

export function TodoCard({ todos }: { todos: readonly DashboardTodo[] }): React.JSX.Element {
  const navigate = useNavigate()
  const { token } = theme.useToken()
  return (
    <Card size="small" title="待处理事项" extra={todos.length > 0 ? `${todos.length} 项` : null}>
      {todos.length === 0 ? (
        <Flex align="center" gap={8} style={{ padding: '8px 0' }}>
          <CheckCircleOutlined style={{ color: token.colorSuccess }} />
          <Typography.Text type="secondary">暂无待处理事项</Typography.Text>
        </Flex>
      ) : (
        <Flex vertical gap={8}>
          {todos.map(todo => (
            <Flex key={todo.key} align="center" gap={8}>
              <Tag color={TODO_LEVEL_META[todo.level].color} style={{ marginInlineEnd: 0 }}>
                {TODO_LEVEL_META[todo.level].label}
              </Tag>
              <Typography.Text style={{ flex: 1 }} ellipsis={{ tooltip: todo.label }}>
                {todo.label}
              </Typography.Text>
              <SectionTag section={todo.section} />
              <Button size="small" type="link" onClick={() => navigate(sectionPath(todo.section))}>
                去处理
              </Button>
            </Flex>
          ))}
        </Flex>
      )}
    </Card>
  )
}
