/**
 * @file 页头
 * @description 每个页面顶部统一的标题区：标题、一句话说明这个页面帮用户做什么，右侧放该页面的主要操作；标题下方可以放页面级的切换控件（如标签页）。只负责排版，不含业务逻辑。
 */
import { Flex, Typography } from 'antd'

interface PageHeaderProps {
  title: React.ReactNode
  description?: React.ReactNode
  /** 右侧操作区，主按钮放最右 */
  extra?: React.ReactNode
}

export function PageHeader({ title, description, extra }: PageHeaderProps): React.JSX.Element {
  return (
    <Flex className="page-header" justify="space-between" align="center" gap={10} wrap>
      <div className="page-header-text">
        <Typography.Title level={4} className="page-header-title">
          {title}
        </Typography.Title>
        {description && (
          <Typography.Paragraph type="secondary" className="page-header-description">
            {description}
          </Typography.Paragraph>
        )}
      </div>
      {extra && (
        <Flex gap={8} align="center" wrap className="page-header-extra">
          {extra}
        </Flex>
      )}
    </Flex>
  )
}
