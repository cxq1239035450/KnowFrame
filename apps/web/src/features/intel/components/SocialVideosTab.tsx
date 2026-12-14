/**
 * @file 爆款内容视图
 * @description 组合筛选栏与爆款内容列表；筛选条件保存在组件状态中，变化时重置分页；可按采集批次过滤（来自批次详情的“查看本批结果”，可清除）。互动数据的来源与“—”的含义收在筛选栏末尾的“数据说明”提示中。没有内容时提供去采集批次的按钮。
 */
import { InfoCircleOutlined } from '@ant-design/icons'
import { Button, Empty, Flex, Tooltip, Typography } from 'antd'
import { useState } from 'react'
import { Link } from 'react-router'
import { intelTabUrl } from '@/lib/flow-links'
import { createVideoFilters, toVideoQuery } from '../social-video'
import { BatchFilterTag } from './BatchFilterTag'
import { SocialVideoFilters } from './SocialVideoFilters'
import { SocialVideoTable } from './SocialVideoTable'

const DATA_NOTE =
  '播放与互动数据取自采集时的公开页面；页面打不开时取自搜索结果摘录（标注“搜索摘录”）。拿不到的显示为“—”，不代表 0。爆款内容用于展示、生成用户画像与爆款规律总结，本身不进入入库审批。'

interface SocialVideosTabProps {
  selectedId: string | undefined
  onOpen: (id: string) => void
  /** 只显示这个采集批次的内容 */
  batchId?: string
  onClearBatch?: () => void
}

export function SocialVideosTab({
  selectedId,
  onOpen,
  batchId,
  onClearBatch,
}: SocialVideosTabProps): React.JSX.Element {
  const [filters, setFilters] = useState(() => createVideoFilters())
  const query = { ...toVideoQuery(filters), ...(batchId ? { collectionId: batchId } : {}) }

  return (
    <Flex vertical gap={12}>
      <SocialVideoFilters
        value={filters}
        onChange={setFilters}
        extra={
          <Flex gap={8} align="center">
            {batchId && onClearBatch && <BatchFilterTag onClear={onClearBatch} />}
            <Tooltip title={DATA_NOTE} placement="bottomRight">
              <Typography.Text type="secondary" tabIndex={0} style={{ cursor: 'help' }}>
                <InfoCircleOutlined /> 数据说明
              </Typography.Text>
            </Tooltip>
          </Flex>
        }
      />
      <SocialVideoTable
        key={JSON.stringify(query)}
        query={query}
        selectedId={selectedId}
        onOpen={onOpen}
        emptyText={
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无爆款内容">
            <Link to={intelTabUrl('collections')}>
              <Button type="primary">去采集批次</Button>
            </Link>
          </Empty>
        }
      />
    </Flex>
  )
}
