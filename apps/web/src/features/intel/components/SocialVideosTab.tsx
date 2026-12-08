/**
 * @file 爆款内容标签页
 * @description 组合筛选栏与爆款内容列表；筛选条件保存在组件状态中，变化时重置分页。互动数据取自采集时的公开页面或搜索结果摘录，拿不到的显示“—”。
 */
import { Flex, Typography } from 'antd'
import { useState } from 'react'
import { createVideoFilters, toVideoQuery } from '../social-video'
import { SocialVideoFilters } from './SocialVideoFilters'
import { SocialVideoTable } from './SocialVideoTable'

interface SocialVideosTabProps {
  selectedId: string | undefined
  onOpen: (id: string) => void
}

export function SocialVideosTab({ selectedId, onOpen }: SocialVideosTabProps): React.JSX.Element {
  const [filters, setFilters] = useState(() => createVideoFilters())
  const query = toVideoQuery(filters)

  return (
    <Flex vertical gap={12}>
      <SocialVideoFilters value={filters} onChange={setFilters} />
      <Typography.Text type="secondary">
        播放与互动数据取自采集时的公开页面；页面打不开时取自搜索结果摘录（标注“搜索摘录”）。拿不到的显示为“—”，不代表
        0。爆款内容用于展示、生成用户画像与爆款规律总结，本身不进入入库审批。
      </Typography.Text>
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
