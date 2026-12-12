/**
 * @file 派发任务快捷栏
 * @description 对话输入框上方的一排下拉按钮（情报采集、视频创作、知识入库），每项是一条任务模板并标明“直接执行”（L1）或“需确认”（L2）；选中后把模板交给父组件填入输入框，由用户补全参数后发送。
 */
import { DownOutlined, ThunderboltOutlined } from '@ant-design/icons'
import { Button, Dropdown, Flex, Tag, Typography } from 'antd'
import {
  TASK_SHORTCUT_GROUPS,
  TASK_SHORTCUT_TIER_META,
  TASK_SHORTCUTS,
  type TaskShortcut,
} from '../assistant-shortcuts'

interface TaskShortcutBarProps {
  disabled: boolean
  onPick: (shortcut: TaskShortcut) => void
}

export function TaskShortcutBar({ disabled, onPick }: TaskShortcutBarProps): React.JSX.Element {
  return (
    <Flex align="center" gap={4} wrap>
      <Typography.Text type="secondary" style={{ fontSize: 12, marginInlineEnd: 4 }}>
        <ThunderboltOutlined /> 派发任务
      </Typography.Text>
      {TASK_SHORTCUT_GROUPS.map(group => {
        const shortcuts = TASK_SHORTCUTS.filter(item => item.group === group.key)
        return (
          <Dropdown
            key={group.key}
            disabled={disabled}
            trigger={['click']}
            menu={{
              items: shortcuts.map(item => ({
                key: item.key,
                label: (
                  <Flex justify="space-between" align="center" gap={16}>
                    <span>{item.label}</span>
                    <Tag
                      color={TASK_SHORTCUT_TIER_META[item.tier].color}
                      style={{ marginInlineEnd: 0 }}
                    >
                      {TASK_SHORTCUT_TIER_META[item.tier].label}
                    </Tag>
                  </Flex>
                ),
              })),
              onClick: ({ key }) => {
                const picked = shortcuts.find(item => item.key === key)
                if (picked) onPick(picked)
              },
            }}
          >
            <Button size="small" type="text">
              {group.label} <DownOutlined style={{ fontSize: 10 }} />
            </Button>
          </Dropdown>
        )
      })}
    </Flex>
  )
}
