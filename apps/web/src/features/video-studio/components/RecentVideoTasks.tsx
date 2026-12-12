/**
 * @file 视频制作任务入口
 * @description 在尚未选择任务时，列出最近可生成镜头或剪辑的任务。更早的任务仍可从工作室历史记录进入。
 */
import { ArrowRightOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Empty, Skeleton, Table, Typography } from 'antd'
import { useNavigate } from 'react-router'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useVideoGenerations } from '../api/video-studio.api'
import { hasGeneratedScript } from '../generation-status'
import { videoWorkflowUrl, type VideoWorkflowStep } from '../video-workflow'
import { GenerationStatusTag } from './GenerationStatusTag'

interface Props {
  step: Exclude<VideoWorkflowStep, 'script'>
  open: (id: string) => void
}

export function RecentVideoTasks({ step, open }: Props): React.JSX.Element {
  const { data, isLoading, error, refetch } = useVideoGenerations({ page: 1, pageSize: 100 })
  const navigate = useNavigate()
  const editing = step === 'edit'
  const items =
    data?.items.filter(item => (editing ? item.edit || item.renderId : hasGeneratedScript(item))) ??
    []
  if (error)
    return (
      <Alert
        type="error"
        showIcon
        title={getErrorMessage(error)}
        action={
          <Button size="small" onClick={() => void refetch()}>
            重试
          </Button>
        }
      />
    )
  if (isLoading) return <Skeleton active />
  return (
    <Card size="small" title={editing ? '最近的剪辑任务' : '最近生成的脚本'}>
      {!items.length ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            editing
              ? '最近还没有可剪辑的镜头，请先生成镜头素材。'
              : '最近还没有可用脚本，请先在工作室准备素材。'
          }
        >
          <Button
            type="primary"
            onClick={() => void navigate(videoWorkflowUrl(editing ? 'clips' : 'script'))}
          >
            {editing ? '去生成视频' : '去写脚本'}
          </Button>
        </Empty>
      ) : (
        <Table
          rowKey="id"
          dataSource={items}
          scroll={{ x: 660 }}
          size="small"
          pagination={{ pageSize: 10, hideOnSinglePage: true, showSizeChanger: false }}
          columns={[
            {
              title: '任务',
              render: (_, row) => (
                <Typography.Text
                  strong
                  ellipsis={{ tooltip: true }}
                  style={{ maxWidth: 'min(34vw, 420px)' }}
                >
                  {row.title || row.inputText || '未命名任务'}
                </Typography.Text>
              ),
            },
            {
              title: '规格',
              width: 120,
              render: (_, row) => `${row.durationSec} 秒 · ${row.aspectRatio}`,
            },
            {
              title: '状态',
              width: 122,
              render: (_, row) => <GenerationStatusTag generation={row} />,
            },
            { title: '更新时间', width: 176, render: (_, row) => formatDateTime(row.updatedAt) },
            {
              title: '操作',
              width: 122,
              fixed: 'end',
              render: (_, row) => (
                <Button
                  size="small"
                  type="link"
                  icon={<ArrowRightOutlined />}
                  iconPlacement="end"
                  onClick={() => open(row.id)}
                >
                  {row.running ? '查看进度' : editing ? '打开剪辑' : '制作镜头'}
                </Button>
              ),
            },
          ]}
        />
      )}
    </Card>
  )
}
