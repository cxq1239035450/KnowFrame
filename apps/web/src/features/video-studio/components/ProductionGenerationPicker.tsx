/**
 * @file 视频任务选择
 * @description 镜头生成与剪辑共用的任务搜索栏，支持回到任务列表，保留不在最近一页中的当前任务名称。
 */
import { UnorderedListOutlined } from '@ant-design/icons'
import type { VideoGeneration } from '@knowframe/shared'
import { Button, Flex, Select, Typography } from 'antd'
import { useNavigate } from 'react-router'
import { getErrorMessage } from '@/lib/request'
import { useVideoGenerations } from '../api/video-studio.api'
import { getGenerationBadge } from '../generation-status'
import { videoWorkflowUrl, type VideoWorkflowStep } from '../video-workflow'

interface Props {
  generationId: string | undefined
  generation?: VideoGeneration
  step: Exclude<VideoWorkflowStep, 'script'>
  onChange: (id: string) => void
}

export function ProductionGenerationPicker({
  generationId,
  generation,
  step,
  onChange,
}: Props): React.JSX.Element {
  const { data, isLoading, error } = useVideoGenerations({ page: 1, pageSize: 100 })
  const navigate = useNavigate()
  const recent = data?.items ?? []
  const items =
    generation && !recent.some(item => item.id === generation.id) ? [generation, ...recent] : recent
  const options = items.map(item => ({
    value: item.id,
    label: `${item.title?.trim() || item.inputText?.slice(0, 30) || '未命名任务'} · ${getGenerationBadge(item).label}`,
  }))
  return (
    <Flex gap={10} align="center" wrap className="video-task-picker">
      <Typography.Text strong>生成任务</Typography.Text>
      <Select
        showSearch={{ optionFilterProp: 'label' }}
        aria-label="选择生成任务"
        style={{ flex: '1 1 180px', maxWidth: 460, minWidth: 0 }}
        placeholder="按标题搜索最近的任务"
        loading={isLoading}
        value={generationId}
        options={options}
        onChange={onChange}
      />
      {generation && (
        <Typography.Text type="secondary">
          {generation.durationSec} 秒 · {generation.aspectRatio}
        </Typography.Text>
      )}
      {error && <Typography.Text type="danger">{getErrorMessage(error)}</Typography.Text>}
      {generationId && (
        <Button
          type="text"
          style={{ marginInlineStart: 'auto' }}
          icon={<UnorderedListOutlined />}
          onClick={() => void navigate(videoWorkflowUrl(step))}
        >
          任务列表
        </Button>
      )}
    </Flex>
  )
}
