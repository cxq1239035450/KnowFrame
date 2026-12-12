/**
 * @file 视频分析记录列表
 * @description 视频分析页左栏：分页列出分析任务（标题、状态、bot 结论与总分、来源、时长与创建时间），当前打开的记录高亮；每行是可用键盘操作的按钮，点击后在右栏打开详情。有任务在分析或校验时由 hook 自动刷新；没有记录时引导新建分析。
 */
import { ReloadOutlined } from '@ant-design/icons'
import { VIDEO_ANALYSIS_ORIGIN_LABELS, VideoAnalysisStatus } from '@knowframe/shared'
import { Alert, Button, Card, Empty, Flex, Pagination, Skeleton, theme, Typography } from 'antd'
import { useState } from 'react'
import { ScorecardTag } from '@/components/ScorecardTag'
import { analysisDisplayName, formatDuration } from '@/components/video-analysis/analysis-status'
import { AnalysisStatusTag } from '@/components/video-analysis/AnalysisStatusTag'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useVideoAnalyses } from '../api/video-analysis.api'
import '../video-analysis.css'

export const ANALYSIS_LIST_PAGE_SIZE = 10

interface AnalysisListProps {
  selectedId: string | undefined
  onOpen: (id: string) => void
  onCreate: () => void
}

export function AnalysisList({
  selectedId,
  onOpen,
  onCreate,
}: AnalysisListProps): React.JSX.Element {
  const { token } = theme.useToken()
  const [page, setPage] = useState(1)
  const { data, isFetching, error, refetch } = useVideoAnalyses({
    page,
    pageSize: ANALYSIS_LIST_PAGE_SIZE,
  })
  const items = data?.items ?? []

  return (
    <Card
      title={data ? `分析记录（${data.total}）` : '分析记录'}
      size="small"
      className="analysis-list-card"
      extra={
        <Button
          size="small"
          type="text"
          aria-label="刷新分析记录"
          icon={<ReloadOutlined />}
          loading={isFetching && Boolean(data)}
          onClick={() => void refetch()}
        />
      }
    >
      {error && (
        <Alert
          type="error"
          showIcon
          title={`读取分析记录失败：${getErrorMessage(error)}`}
          style={{ margin: 6 }}
        />
      )}
      {!data && !error && <Skeleton active title={false} paragraph={{ rows: 6 }} />}
      {data && items.length === 0 && (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有分析记录">
          <Button type="primary" onClick={onCreate}>
            新建分析
          </Button>
        </Empty>
      )}
      <Flex vertical gap={2}>
        {items.map(item => {
          const active = item.id === selectedId
          const name = analysisDisplayName(item)
          return (
            <button
              key={item.id}
              type="button"
              className="analysis-list-item"
              aria-current={active || undefined}
              onClick={() => onOpen(item.id)}
              style={
                active
                  ? { background: token.colorPrimaryBg, borderColor: token.colorPrimaryBorder }
                  : undefined
              }
            >
              <Typography.Text strong ellipsis={{ tooltip: name }} style={{ width: '100%' }}>
                {name}
              </Typography.Text>
              <Flex gap={4} align="center" wrap>
                <AnalysisStatusTag analysis={item} />
                {item.status === VideoAnalysisStatus.ANALYZED && (
                  <ScorecardTag review={item.review} />
                )}
              </Flex>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {VIDEO_ANALYSIS_ORIGIN_LABELS[item.origin]} · {formatDuration(item.durationSec)} ·{' '}
                {formatDateTime(item.createdAt)}
              </Typography.Text>
            </button>
          )
        })}
      </Flex>
      {data && data.total > ANALYSIS_LIST_PAGE_SIZE && (
        <Flex justify="center" style={{ padding: '8px 0 4px' }}>
          <Pagination
            simple
            size="small"
            current={page}
            pageSize={ANALYSIS_LIST_PAGE_SIZE}
            total={data.total}
            onChange={setPage}
          />
        </Flex>
      )}
    </Card>
  )
}
