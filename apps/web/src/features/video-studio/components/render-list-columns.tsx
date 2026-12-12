/**
 * @file 成片列表表格列
 * @description 展示标题与主题、来源、发布状态、登记时间，预览和发布操作交由列表组件处理。
 */
import type { VideoRender, VideoRenderSource } from '@knowframe/shared'
import { Button, Flex, Space, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { formatDateTime } from '@/lib/format'
import { RENDER_SOURCE_META, renderDisplayName } from '../video-render'
import { RenderPublishStatus } from './RenderPublishStatus'

export interface RenderRowActions {
  onPreview: (render: VideoRender) => void
  onPublish: (render: VideoRender) => void
}

export function buildRenderColumns(actions: RenderRowActions): ColumnsType<VideoRender> {
  return [
    {
      title: '成片',
      key: 'title',
      ellipsis: { showTitle: false },
      render: (_, render) => {
        const name = renderDisplayName(render)
        return (
          <Flex vertical>
            <Typography.Text strong ellipsis={{ tooltip: name }}>
              {name}
            </Typography.Text>
            {render.topic && (
              <Typography.Text type="secondary" ellipsis={{ tooltip: render.topic }}>
                {render.topic}
              </Typography.Text>
            )}
          </Flex>
        )
      },
    },
    {
      title: '来源',
      dataIndex: 'source',
      width: 72,
      render: (source: VideoRenderSource) => (
        <Tag color={RENDER_SOURCE_META[source].color}>{RENDER_SOURCE_META[source].label}</Tag>
      ),
    },
    {
      title: '发布',
      key: 'publish',
      width: 120,
      render: (_, render) => <RenderPublishStatus renderId={render.id} />,
    },
    { title: '登记时间', dataIndex: 'createdAt', width: 170, render: formatDateTime },
    {
      title: '操作',
      key: 'action',
      width: 116,
      fixed: 'end',
      render: (_, render) => (
        <Space size={0}>
          <Button type="link" size="small" onClick={() => actions.onPreview(render)}>
            预览
          </Button>
          <Button type="link" size="small" onClick={() => actions.onPublish(render)}>
            发布
          </Button>
        </Space>
      ),
    },
  ]
}
