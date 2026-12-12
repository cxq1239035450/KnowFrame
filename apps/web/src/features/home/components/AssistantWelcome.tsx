/**
 * @file 助手新会话页
 * @description 常用和分类任务均只将模板填入输入区，常见问题则直接发送，涉及采集、入库和发布的操作需另行确认。
 */
import {
  AuditOutlined,
  BulbOutlined,
  EditOutlined,
  FireOutlined,
  RadarChartOutlined,
  RightOutlined,
} from '@ant-design/icons'
import { AssistantToolTier } from '@knowframe/shared'
import { Flex, Segmented, Typography } from 'antd'
import { useState } from 'react'
import {
  featuredShortcuts,
  TASK_SHORTCUT_GROUPS,
  TASK_SHORTCUTS,
  type TaskShortcut,
  type TaskShortcutGroup,
} from '../assistant-shortcuts'

const QUESTIONS = [
  '最近有哪些双审分歧或评分异常需要复核？',
  '哪些入库候选在双审中都拿到了高分？',
  '根据已启用的行业配置，下一步该采集什么、拍什么？',
]
const GROUP_ICONS = { intel: RadarChartOutlined, video: EditOutlined, knowledge: AuditOutlined }
type Group = 'featured' | TaskShortcutGroup
const GROUPS: { value: Group; label: string }[] = [
  { value: 'featured', label: '常用' },
  ...TASK_SHORTCUT_GROUPS.map(({ key, label }) => ({ value: key, label })),
]

interface AssistantWelcomeProps {
  disabled: boolean
  onPick: (shortcut: TaskShortcut) => void
  onAsk: (question: string) => void
}

function ShortcutTile({
  item,
  disabled,
  onPick,
}: Pick<AssistantWelcomeProps, 'disabled' | 'onPick'> & { item: TaskShortcut }): React.JSX.Element {
  const Icon = item.key === 'collect-social' ? FireOutlined : GROUP_ICONS[item.group]
  return (
    <button
      type="button"
      className="home-shortcut"
      data-group={item.group}
      disabled={disabled}
      onClick={() => onPick(item)}
    >
      <Icon className="home-shortcut-icon" />
      <span className="home-shortcut-text">
        <span className="home-shortcut-title">
          {item.label}
          {item.tier === AssistantToolTier.L2 && <span className="home-needs-confirm">需确认</span>}
        </span>
        <span className="home-shortcut-hint">{item.hint}</span>
      </span>
    </button>
  )
}

export function AssistantWelcome({
  disabled,
  onPick,
  onAsk,
}: AssistantWelcomeProps): React.JSX.Element {
  const [group, setGroup] = useState<Group>('featured')
  const items =
    group === 'featured' ? featuredShortcuts() : TASK_SHORTCUTS.filter(item => item.group === group)
  return (
    <div className="home-welcome">
      <header>
        <h1>今天想先做什么？</h1>
        <p>选择一项任务补充参数，或直接向运营助手提问。</p>
      </header>
      <section aria-label="任务模板">
        <div className="home-group-switch">
          <Segmented<Group>
            aria-label="任务分组"
            options={GROUPS}
            value={group}
            onChange={setGroup}
          />
        </div>
        <div className="home-shortcut-grid">
          {items.map(item => (
            <ShortcutTile key={item.key} item={item} disabled={disabled} onPick={onPick} />
          ))}
        </div>
      </section>
      <section aria-label="常用问题">
        <Flex align="center" gap={6} className="home-question-title">
          <BulbOutlined />
          直接提问
        </Flex>
        {QUESTIONS.map(question => (
          <button
            type="button"
            key={question}
            className="home-question"
            disabled={disabled}
            onClick={() => onAsk(question)}
          >
            <Typography.Text>{question}</Typography.Text>
            <RightOutlined />
          </button>
        ))}
      </section>
    </div>
  )
}
