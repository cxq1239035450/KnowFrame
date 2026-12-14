/**
 * @file “成片列表”标签页
 * @description 成片与发布页的成片列表：分页展示成片与发布状态，行内发布、预览、返回来源任务，可上传本地视频；技术参数位于展开行，来源任务的成片高亮。没有成片时引导去视频剪辑。
 */
import { ReloadOutlined, UploadOutlined } from '@ant-design/icons'
import type { VideoPublication, VideoRender } from '@knowframe/shared'
import { Alert, Button, Card, Empty, Flex, Modal, Space, Table, Typography } from 'antd'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { VideoPlayer } from '@/components/VideoPlayer'
import { getErrorMessage } from '@/lib/request'
import { useBatchRenderPublications } from '../api/video-publication.api'
import { useVideoRenders } from '../api/video-studio.api'
import { renderDisplayName } from '../video-render'
import { videoWorkflowUrl } from '../video-workflow'
import { type PublishTarget, PublishRenderModal } from './PublishRenderModal'
import { buildRenderColumns } from './render-list-columns'
import { RenderTechDetails } from './RenderTechDetails'
import { UploadRenderModal } from './UploadRenderModal'
import '../video-workflow.css'

const PAGE_SIZE = 20

interface RenderListTabProps {
  /** 来源任务，对应的成片高亮，空列表引导到该任务的剪辑 */
  generationId?: string
  onViewPublications: (renderId: string) => void
}

export function RenderListTab({
  generationId,
  onViewPublications,
}: RenderListTabProps): React.JSX.Element {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [previewing, setPreviewing] = useState<VideoRender>()
  const [uploading, setUploading] = useState(false)
  const [publishing, setPublishing] = useState<PublishTarget>()
  const { data, isFetching, error, refetch } = useVideoRenders({ page, pageSize: PAGE_SIZE })
  const renderIds = useMemo(() => (data?.items ?? []).map(item => item.id), [data?.items])
  const publications = useBatchRenderPublications(renderIds)
  const publicationsByRender = useMemo(() => {
    if (!publications.data) return undefined
    const grouped = new Map<string, VideoPublication[]>()
    for (const item of publications.data.items) {
      const list = grouped.get(item.renderId) ?? []
      list.push(item)
      grouped.set(item.renderId, list)
    }
    return grouped
  }, [publications.data])

  const columns = buildRenderColumns({
    onPreview: setPreviewing,
    onOpenTask: id => void navigate(videoWorkflowUrl('edit', id)),
    currentGenerationId: generationId ?? undefined,
    publicationsByRender,
    publicationsLoading: publications.isLoading,
    publicationsFailed: Boolean(publications.error),
    onPublish: render =>
      setPublishing({
        renderId: render.id,
        title: renderDisplayName(render),
        generationId: render.generationId,
        renderCreatedAt: render.createdAt,
      }),
  })

  return (
    <Card
      title="成片"
      size="small"
      extra={
        <Space>
          <Button size="small" icon={<ReloadOutlined />} onClick={() => void refetch()}>
            刷新
          </Button>
          <Button size="small" icon={<UploadOutlined />} onClick={() => setUploading(true)}>
            上传视频
          </Button>
        </Space>
      }
    >
      <Flex vertical gap={12}>
        {error && (
          <Alert type="error" showIcon title={`读取成片列表失败：${getErrorMessage(error)}`} />
        )}
        <Table
          rowKey="id"
          size="small"
          columns={columns}
          dataSource={data?.items}
          loading={isFetching && !data}
          scroll={{ x: 770 }}
          rowClassName={render =>
            generationId && render.generationId === generationId ? 'video-render-current' : ''
          }
          expandable={{ expandedRowRender: render => <RenderTechDetails render={render} /> }}
          pagination={{
            current: page,
            pageSize: PAGE_SIZE,
            total: data?.total ?? 0,
            onChange: setPage,
            showSizeChanger: false,
          }}
          locale={{
            emptyText: (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有成片。">
                <Button
                  type="primary"
                  onClick={() => void navigate(videoWorkflowUrl('edit', generationId))}
                >
                  去视频剪辑
                </Button>
              </Empty>
            ),
          }}
        />
      </Flex>
      <Modal
        title={previewing ? renderDisplayName(previewing) : ''}
        open={Boolean(previewing)}
        footer={null}
        width={760}
        destroyOnHidden
        onCancel={() => setPreviewing(undefined)}
      >
        {previewing && (
          <Flex vertical gap={8}>
            <VideoPlayer src={previewing.mediaUrl} />
            {previewing.topic && (
              <Typography.Text type="secondary">主题：{previewing.topic}</Typography.Text>
            )}
          </Flex>
        )}
      </Modal>
      <UploadRenderModal open={uploading} onClose={() => setUploading(false)} />
      <PublishRenderModal
        target={publishing}
        onClose={() => setPublishing(undefined)}
        onViewPublications={renderId => {
          setPublishing(undefined)
          onViewPublications(renderId)
        }}
      />
    </Card>
  )
}
