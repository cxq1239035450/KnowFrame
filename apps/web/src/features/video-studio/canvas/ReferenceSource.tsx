/**
 * @file 已分析视频选择器
 * @description 支持分页、爆款来源筛选、另页上传分析与刷新。只处理可参考的视频，失效或模拟数据不能带入助手。
 */
import { ReloadOutlined } from '@ant-design/icons'
import type { VideoAnalysis } from '@knowframe/shared'
import { Alert, Button, Empty, Flex, Pagination, Segmented, Select, Spin } from 'antd'
import { useState } from 'react'
import { VIDEO_ANALYSIS_PATH } from '@/app/navigation'
import { getErrorMessage } from '@/lib/request'
import { REFERENCE_PAGE_SIZE, useCanvasSources } from '../api/canvas-reference.api'
import { referenceDuration } from './video-binding'

interface Props {
  source?: VideoAnalysis
  loading: boolean
  onSelect: (id: string) => void
  onRefresh: () => void
}
export function ReferenceSource({
  source,
  loading,
  onSelect,
  onRefresh,
}: Props): React.JSX.Element {
  const [page, setPage] = useState(1)
  const [social, setSocial] = useState(false)
  const list = useCanvasSources(page, social)
  const options = (list.data?.items ?? []).filter(s => referenceDuration(s) > 0)
  const refresh = (): void => {
    void list.refetch()
    onRefresh()
  }
  return (
    <Flex vertical gap={12}>
      <Flex justify="space-between" gap={8} align="center" wrap>
        <Segmented
          options={['全部分析', '爆款视频']}
          value={social ? '爆款视频' : '全部分析'}
          onChange={key => {
            setSocial(key === '爆款视频')
            setPage(1)
          }}
        />
        <Flex align="center">
          <Button
            type="link"
            size="small"
            target="_blank"
            rel="noopener noreferrer"
            href={VIDEO_ANALYSIS_PATH}
          >
            上传并分析
          </Button>
          <Button
            type="text"
            size="small"
            aria-label="刷新分析列表"
            loading={list.isFetching}
            icon={<ReloadOutlined />}
            onClick={refresh}
          />
        </Flex>
      </Flex>
      {list.isError ? (
        <Alert
          showIcon
          type="error"
          title={getErrorMessage(list.error)}
          action={<Button onClick={refresh}>重试</Button>}
        />
      ) : list.isLoading ? (
        <Spin />
      ) : !options.length && !source ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={list.data?.total ? '当前页没有可用的真实视频分析' : '暂无已完成的视频分析'}
        />
      ) : (
        <Select
          aria-label="选择已分析视频"
          loading={loading}
          placeholder="选择一条已分析视频"
          value={source?.id}
          onChange={onSelect}
          options={options.map(item => ({ value: item.id, label: item.title, title: item.title }))}
          labelRender={({ label }) => label ?? source?.title}
          notFoundContent="当前页没有可用的分析"
        />
      )}
      <Pagination
        simple
        size="small"
        hideOnSinglePage
        current={page}
        onChange={setPage}
        pageSize={REFERENCE_PAGE_SIZE}
        total={list.data?.total ?? 0}
        showSizeChanger={false}
      />
    </Flex>
  )
}
