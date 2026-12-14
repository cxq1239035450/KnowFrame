/**
 * @file 成片列表表格列
 * @description 展示标题与主题、来源、发布状态、登记时间；行内主操作为发布，次操作为预览和返回来源任务（仅生成的成片），回调交由列表组件处理。
 */
import type { VideoPublication, VideoRender, VideoRenderSource } from '@knowframe/shared'
import { Button, Flex, Space, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { formatDateTime } from '@/lib/format'
import { RENDER_SOURCE_META, renderDisplayName } from '../video-render'
import { RenderPublishStatus } from './RenderPublishStatus'

export interface RenderRowActions {
  onPreview: (render: VideoRender) => void
  onPublish: (render: VideoRender) => void
  onOpenTask: (generationId: string) => void
  /** 当前任务的成片发布按钮为主按钮，其他行用链接样式，避免整列主按钮 */
  currentGenerationId?: string
  publicationsByRender?: ReadonlyMap<string, readonly VideoPublication[]>
  publicationsLoading?: boolean
  publicationsFailed?: boolean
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
      render: (_, render) => (
        <RenderPublishStatus
          renderId={render.id}
          items={
            actions.publicationsByRender
              ? (actions.publicationsByRender.get(render.id) ?? [])
              : undefined
          }
          loading={actions.publicationsLoading}
          failed={actions.publicationsFailed}
        />
      ),
    },
    { title: '登记时间', dataIndex: 'createdAt', width: 170, render: formatDateTime },
    {
      title: '操作',
      key: 'action',
      width: 196,
      fixed: 'end',
      render: (_, render) => (
        <Space size={0}>
          <Button
            type={
              render.generationId && render.generationId === actions.currentGenerationId
                ? 'primary'
                : 'link'
            }
            size="small"
            onClick={() => actions.onPublish(render)}
          >
            发布
          </Button>
          <Button type="link" size="small" onClick={() => actions.onPreview(render)}>
            预览
          </Button>
          {render.generationId && (
            <Button
              type="link"
              size="small"
              onClick={() => render.generationId && actions.onOpenTask(render.generationId)}
            >
              查看任务
            </Button>
          )}
        </Space>
      ),
    },
  ]
}
