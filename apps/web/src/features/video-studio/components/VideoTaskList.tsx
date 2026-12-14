/**
 * @file 全部视频任务列表
 * @description 脚本创作页「全部任务」抽屉的内容，是切换任务的唯一入口：服务端检索与分页，点标题在脚本创作页打开任务，主操作按任务进度跳到对应步骤（只换页，不提交生成）。
 */
import {
  ArrowRightOutlined,
  FileTextOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons'
import { type VideoGeneration, VideoGenerationStatus } from '@knowframe/shared'
import { Alert, Button, Empty, Flex, Input, Pagination, Select, Skeleton, Typography } from 'antd'
import { useNavigate } from 'react-router'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useVideoGenerations } from '../api/video-studio.api'
import { GENERATION_STATUS_META } from '../generation-status'
import { useTaskSearch } from '../hooks/useTaskSearch'
import { formatPublishLabel } from '../publish-options'
import { scriptNextLabel, taskRoute, taskTitle } from '../task-route'
import { videoWorkflowUrl } from '../video-workflow'
import { GenerationStatusTag } from './GenerationStatusTag'
import '../video-tasks.css'

interface Props {
  selectedId?: string
  /** 在脚本创作页打开任务 */
  open: (id: string) => void
  /** 跳到其他步骤之前调用，用于关闭抽屉 */
  onNavigate?: () => void
  onCreate?: () => void
}

const statusOptions = Object.values(VideoGenerationStatus).map(value => ({
  value,
  label: GENERATION_STATUS_META[value].label,
}))

function TaskRow({
  item,
  open,
  selectedId,
  onNavigate,
}: Props & { item: VideoGeneration }): React.JSX.Element {
  const navigate = useNavigate()
  const route = taskRoute(item)
  const continueVideo = route.step === 'clips'
  const go = (): void => {
    if (route.step === 'script') {
      open(item.id)
      return
    }
    onNavigate?.()
    void navigate(videoWorkflowUrl(route.step, item.id))
  }
  return (
    <li className="video-task-row" aria-current={selectedId === item.id ? 'true' : undefined}>
      <div className="video-task-cover">
        {item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" /> : <FileTextOutlined />}
      </div>
      <div className="video-task-content">
        <button type="button" title={taskTitle(item)} onClick={() => open(item.id)}>
          {taskTitle(item)}
        </button>
        <div>
          {formatPublishLabel(item, false)} · {item.durationSec} 秒 · {item.aspectRatio} ·{' '}
          {item.shots.length} 镜
        </div>
      </div>
      <div className="video-task-state">
        <GenerationStatusTag generation={item} />
        <time dateTime={item.updatedAt}>{formatDateTime(item.updatedAt)}</time>
      </div>
      <Flex gap={4} align="center" className="video-task-buttons">
        {route.step !== 'script' && (
          <Button type="text" onClick={() => open(item.id)}>
            查看脚本
          </Button>
        )}
        <Button
          type={continueVideo ? 'primary' : 'link'}
          ghost={continueVideo}
          icon={<ArrowRightOutlined />}
          iconPlacement="end"
          onClick={go}
        >
          {continueVideo ? scriptNextLabel(item) : route.label}
        </Button>
      </Flex>
    </li>
  )
}

export function VideoTaskList(props: Props): React.JSX.Element {
  const { query, keyword, setKeyword, setPage, setStatus, clear } = useTaskSearch()
  const { data, error, isLoading, isFetching, refetch } = useVideoGenerations(query)
  const filtered = Boolean(query.keyword || query.status || query.page > 1)
  return (
    <section className="video-task-list" aria-label="全部视频任务">
      <Flex gap={12} align="center" wrap className="video-task-filter">
        <Typography.Title level={5} style={{ margin: 0 }}>
          全部任务
          {data && <span className="video-task-count">{data.total}</span>}
        </Typography.Title>
        <Input
          allowClear
          prefix={<SearchOutlined />}
          value={keyword}
          maxLength={100}
          aria-label="搜索任务标题或文案"
          onChange={e => setKeyword(e.target.value)}
          placeholder="搜索标题或原始文案"
        />
        <Select
          aria-label="按任务状态筛选"
          allowClear
          placeholder="全部状态"
          options={statusOptions}
          value={query.status}
          onChange={setStatus}
        />
        <Button
          icon={<ReloadOutlined spin={isFetching} />}
          aria-label="刷新任务"
          onClick={() => void refetch()}
        />
      </Flex>
      {error && (
        <Alert
          type="error"
          showIcon
          title={getErrorMessage(error)}
          action={<Button onClick={() => void refetch()}>重试</Button>}
        />
      )}
      {isLoading ? (
        <Skeleton active paragraph={{ rows: 4 }} />
      ) : data?.items.length ? (
        <>
          <ul>
            {data.items.map(item => (
              <TaskRow key={item.id} {...props} item={item} />
            ))}
          </ul>
          <Pagination
            current={query.page}
            pageSize={query.pageSize}
            total={data.total}
            onChange={setPage}
            showSizeChanger={false}
            hideOnSinglePage
            align="end"
            responsive
          />
        </>
      ) : (
        !error && (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={filtered ? '没有匹配的任务' : '还没有视频任务。'}
          >
            {filtered ? (
              <Button onClick={clear}>清除筛选</Button>
            ) : (
              props.onCreate && (
                <Button type="primary" icon={<PlusOutlined />} onClick={props.onCreate}>
                  新建脚本
                </Button>
              )
            )}
          </Empty>
        )
      )}
    </section>
  )
}
