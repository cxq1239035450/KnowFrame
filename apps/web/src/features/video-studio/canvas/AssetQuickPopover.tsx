/**
 * @file 画布资产快捷操作气泡
 * @description 点击资产卡片上的管理按钮后在按钮旁弹出的气泡外壳：不重复卡片标题，内容区承载常用操作，底部左侧是可选的说明、右侧是「精细操作」入口（关闭气泡并打开工作台操作面板）。内容由各资产卡片提供，外壳不发请求。
 */
import { RightOutlined } from '@ant-design/icons'
import { Button, Flex, Popover, Typography } from 'antd'
import { useState } from 'react'
import './asset-quick.css'

interface Props {
  label: string
  /** 底部左侧的简短说明，例如数量或限制 */
  hint?: React.ReactNode
  /** 打开操作面板中对应的完整编辑器 */
  onDetail: () => void
  children: React.ReactNode
}

export function AssetQuickPopover({ label, hint, onDetail, children }: Props): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger="click"
      placement="rightTop"
      arrow={false}
      styles={{ container: { padding: 0 } }}
      content={
        <div className="kf-asset-quick">
          <div className="kf-asset-quick__body">{children}</div>
          <Flex className="kf-asset-quick__foot" align="center" justify="space-between" gap={8}>
            <Typography.Text type="secondary" className="kf-asset-quick__hint">
              {hint}
            </Typography.Text>
            <Button
              type="link"
              size="small"
              onClick={() => {
                setOpen(false)
                onDetail()
              }}
            >
              精细操作 <RightOutlined />
            </Button>
          </Flex>
        </div>
      }
    >
      <Button type="link" size="small">
        {label}
      </Button>
    </Popover>
  )
}
