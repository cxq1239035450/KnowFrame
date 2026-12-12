/**
 * @file “成片列表”标签页
 * @description 分页展示成片与发布状态，支持预览、上传本地视频和发布，技术参数位于展开行。
 */
import { ReloadOutlined, UploadOutlined } from '@ant-design/icons'
import type { VideoRender } from '@knowframe/shared'
import { Alert, Button, Card, Flex, Modal, Space, Table, Typography } from 'antd'
import { useState } from 'react'
import { VideoPlayer } from '@/components/VideoPlayer'
import { getErrorMessage } from '@/lib/request'
import { useVideoRenders } from '../api/video-studio.api'
import { renderDisplayName } from '../video-render'
import { type PublishTarget, PublishRenderModal } from './PublishRenderModal'
import { buildRenderColumns } from './render-list-columns'
import { RenderTechDetails } from './RenderTechDetails'
import { UploadRenderModal } from './UploadRenderModal'

const PAGE_SIZE = 20

interface RenderListTabProps {
  onViewPublications: (renderId: string) => void
}

export function RenderListTab({ onViewPublications }: RenderListTabProps): React.JSX.Element {
  const [page, setPage] = useState(1)
  const [previewing, setPreviewing] = useState<VideoRender>()
  const [uploading, setUploading] = useState(false)
  const [publishing, setPublishing] = useState<PublishTarget>()
  const { data, isFetching, error, refetch } = useVideoRenders({ page, pageSize: PAGE_SIZE })

  const columns = buildRenderColumns({
    onPreview: setPreviewing,
    onPublish: render =>
      setPublishing({
        renderId: render.id,
        title: renderDisplayName(render),
        generationId: render.generationId,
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
          <Button
            size="small"
            type="primary"
            icon={<UploadOutlined />}
            onClick={() => setUploading(true)}
          >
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
          scroll={{ x: 690 }}
          expandable={{ expandedRowRender: render => <RenderTechDetails render={render} /> }}
          pagination={{
            current: page,
            pageSize: PAGE_SIZE,
            total: data?.total ?? 0,
            onChange: setPage,
            showSizeChanger: false,
          }}
          locale={{ emptyText: '还没有成片。在「视频剪辑」中合成，或点击右上角上传视频。' }}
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
