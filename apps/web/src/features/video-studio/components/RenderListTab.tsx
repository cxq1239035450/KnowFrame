/**
 * @file “视频列表”标签页
 * @description 分页展示已登记的成片（来源、引擎、分辨率、大小、评分次数与时间），可预览、进入打分、查看汇总或发布到社媒平台，并支持上传本地视频。
 */
import { ReloadOutlined, UploadOutlined } from '@ant-design/icons'
import type { VideoRender, VideoRenderSource } from '@knowframe/shared'
import { Alert, Button, Card, Flex, Modal, Space, Table, Tag, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'
import { VideoPlayer } from '@/components/VideoPlayer'
import { formatBytes, formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useVideoRenders } from '../api/video-studio.api'
import { formatResolution, RENDER_SOURCE_META, renderDisplayName } from '../video-render'
import { type PublishTarget, PublishRenderModal } from './PublishRenderModal'
import { UploadRenderModal } from './UploadRenderModal'

const PAGE_SIZE = 20

interface RenderListTabProps {
  onRate: (renderId: string) => void
  onSummary: (renderId: string) => void
  onViewPublications: (renderId: string) => void
}

export function RenderListTab({
  onRate,
  onSummary,
  onViewPublications,
}: RenderListTabProps): React.JSX.Element {
  const [page, setPage] = useState(1)
  const [previewing, setPreviewing] = useState<VideoRender>()
  const [uploading, setUploading] = useState(false)
  const [publishing, setPublishing] = useState<PublishTarget>()
  const { data, isFetching, error, refetch } = useVideoRenders({ page, pageSize: PAGE_SIZE })

  const columns: ColumnsType<VideoRender> = [
    {
      title: '视频',
      key: 'title',
      ellipsis: true,
      render: (_, render) => <strong>{renderDisplayName(render)}</strong>,
    },
    {
      title: '主题',
      dataIndex: 'topic',
      ellipsis: true,
      render: (topic: string | null) => topic ?? '—',
    },
    {
      title: '来源',
      dataIndex: 'source',
      width: 80,
      render: (source: VideoRenderSource) => (
        <Tag color={RENDER_SOURCE_META[source].color}>{RENDER_SOURCE_META[source].label}</Tag>
      ),
    },
    {
      title: '渲染引擎',
      dataIndex: 'renderEngine',
      width: 110,
      render: (engine: string | null) => engine ?? '—',
    },
    {
      title: '分辨率',
      key: 'resolution',
      width: 100,
      render: (_, r) => formatResolution(r.width, r.height),
    },
    { title: '大小', dataIndex: 'bytes', width: 90, render: formatBytes },
    { title: '评分次数', dataIndex: 'ratingCount', width: 90 },
    { title: '最近评分', dataIndex: 'lastRatedAt', width: 170, render: formatDateTime },
    { title: '登记时间', dataIndex: 'createdAt', width: 170, render: formatDateTime },
    {
      title: '操作',
      key: 'action',
      width: 200,
      render: (_, render) => (
        <Space size={0}>
          <Button type="link" size="small" onClick={() => onRate(render.id)}>
            打分
          </Button>
          <Button type="link" size="small" onClick={() => setPreviewing(render)}>
            查看
          </Button>
          <Button type="link" size="small" onClick={() => onSummary(render.id)}>
            汇总
          </Button>
          <Button
            type="link"
            size="small"
            onClick={() =>
              setPublishing({
                renderId: render.id,
                title: renderDisplayName(render),
                generationId: render.generationId,
              })
            }
          >
            发布
          </Button>
        </Space>
      ),
    },
  ]

  return (
    <Card
      title="已登记视频"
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
          <Alert type="error" showIcon title={`读取视频列表失败：${getErrorMessage(error)}`} />
        )}
        <Table
          rowKey="id"
          size="small"
          columns={columns}
          dataSource={data?.items}
          loading={isFetching && !data}
          scroll={{ x: 1200 }}
          pagination={{
            current: page,
            pageSize: PAGE_SIZE,
            total: data?.total ?? 0,
            onChange: setPage,
            showSizeChanger: false,
          }}
          locale={{ emptyText: '还没有登记视频。在“生成”页生成视频，或点击右上角上传。' }}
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
