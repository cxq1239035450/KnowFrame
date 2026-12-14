/**
 * @file 帮助提示
 * @description 页面只保留一句话说明，较长的解释收进问号图标的悬浮提示；可通过键盘聚焦查看。只负责展示。
 */
import { QuestionCircleOutlined } from '@ant-design/icons'
import { Tooltip } from 'antd'

interface HelpTipProps {
  title: React.ReactNode
  /** 读屏软件读出的名称 */
  label?: string
}

export function HelpTip({ title, label = '查看说明' }: HelpTipProps): React.JSX.Element {
  return (
    <Tooltip title={title}>
      <QuestionCircleOutlined
        role="img"
        aria-label={label}
        tabIndex={0}
        className="help-tip"
        style={{ color: 'var(--ant-color-text-tertiary, #6e7480)', cursor: 'help' }}
      />
    </Tooltip>
  )
}
