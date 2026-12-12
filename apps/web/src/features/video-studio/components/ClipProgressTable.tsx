/**
 * @file 镜头素材进度表
 * @description 按镜头列出最新一次生成的素材（整段一次生成的素材显示为“整段”）：状态与失败原因、规格、是否带原生声音（有声/静音）、片段预览，以及勾选再次付费重新生成；状态未知或仍在进行的素材不可勾选。
 */
import type { VideoClip } from '@knowframe/shared'
import { Checkbox, Flex, Table, Tag, Typography } from 'antd'
import {
  canRegenerateClip,
  clipAudioLabel,
  CLIP_STATUS_LABELS,
  clipShotLabel,
  formatClipSpec,
  latestClips,
} from '../video-clips'

interface ClipProgressTableProps {
  clips: VideoClip[]
  selected: string[]
  /** 不可勾选重新生成（表单禁用或视频生成服务未配置） */
  selectionDisabled: boolean
  onSelectionChange: (ids: string[]) => void
}

export function ClipProgressTable({
  clips,
  selected,
  selectionDisabled,
  onSelectionChange,
}: ClipProgressTableProps): React.JSX.Element {
  return (
    <Table
      size="small"
      scroll={{ x: 640 }}
      rowKey="id"
      pagination={false}
      dataSource={latestClips(clips)}
      columns={[
        { title: '镜头', dataIndex: 'shotIndex', render: (index: number) => clipShotLabel(index) },
        {
          title: '状态',
          key: 'status',
          render: (_, clip) => (
            <Flex vertical gap={4}>
              <Tag>{CLIP_STATUS_LABELS[clip.status]}</Tag>
              {clip.error && <Typography.Text type="danger">{clip.error}</Typography.Text>}
            </Flex>
          ),
        },
        { title: '规格', key: 'spec', render: (_, clip) => formatClipSpec(clip) },
        {
          title: '声音',
          key: 'audio',
          render: (_, clip) => (
            <Tag color={clip.audio ? 'blue' : 'default'}>{clipAudioLabel(clip.audio)}</Tag>
          ),
        },
        {
          title: '素材',
          key: 'preview',
          render: (_, clip) =>
            clip.mediaUrl ? (
              <a href={clip.mediaUrl} target="_blank" rel="noreferrer">
                预览片段
              </a>
            ) : (
              '—'
            ),
        },
        {
          title: '重新生成',
          key: 'retry',
          render: (_, clip) => (
            <Checkbox
              checked={selected.includes(clip.id)}
              disabled={selectionDisabled || !canRegenerateClip(clip)}
              onChange={event =>
                onSelectionChange(
                  event.target.checked
                    ? [...selected, clip.id]
                    : selected.filter(id => id !== clip.id),
                )
              }
            >
              再次计费
            </Checkbox>
          ),
        },
      ]}
    />
  )
}
