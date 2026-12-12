/**
 * @file 爆款内容视图
 * @description 组合筛选栏与爆款内容列表；筛选条件保存在组件状态中，变化时重置分页。互动数据的来源与“—”的含义收在筛选栏末尾的“数据说明”提示中，不占列表上方的空间。
 */
import { InfoCircleOutlined } from '@ant-design/icons'
import { Flex, Tooltip, Typography } from 'antd'
import { useState } from 'react'
import { createVideoFilters, toVideoQuery } from '../social-video'
import { SocialVideoFilters } from './SocialVideoFilters'
import { SocialVideoTable } from './SocialVideoTable'

const DATA_NOTE =
  '播放与互动数据取自采集时的公开页面；页面打不开时取自搜索结果摘录（标注“搜索摘录”）。拿不到的显示为“—”，不代表 0。爆款内容用于展示、生成用户画像与爆款规律总结，本身不进入入库审批。'

interface SocialVideosTabProps {
  selectedId: string | undefined
  onOpen: (id: string) => void
}

export function SocialVideosTab({ selectedId, onOpen }: SocialVideosTabProps): React.JSX.Element {
  const [filters, setFilters] = useState(() => createVideoFilters())
  const query = toVideoQuery(filters)

  return (
    <Flex vertical gap={12}>
      <SocialVideoFilters
        value={filters}
        onChange={setFilters}
        extra={
          <Tooltip title={DATA_NOTE} placement="bottomRight">
            <Typography.Text type="secondary" tabIndex={0} style={{ cursor: 'help' }}>
              <InfoCircleOutlined /> 数据说明
            </Typography.Text>
          </Tooltip>
        }
      />
      <SocialVideoTable
        key={JSON.stringify(query)}
        query={query}
        selectedId={selectedId}
        onOpen={onOpen}
        emptyText="暂无爆款内容，可在“采集批次”中按关键词 / Hashtag 采集，或等待每日定时采集"
      />
    </Flex>
  )
}
