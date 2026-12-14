/**
 * @file 镜头素材与历史进度
 * @description 按当前分段范围查看最新素材及其他历史版本，允许直接预览。重做由生成计划按当前参数和实际输入快照确定。
 */
import { PlayCircleOutlined } from '@ant-design/icons'
import {
  type VideoClip,
  VideoClipStatus,
  type VideoClipSegment,
  videoSegmentLabel,
} from '@knowframe/shared'
import { Button, Flex, Modal, Segmented, Table, Tag, Typography } from 'antd'
import { useState } from 'react'
import { VideoPlayer } from '@/components/VideoPlayer'
import { formatDateTime } from '@/lib/format'
import { clipAudioLabel, CLIP_STATUS_LABELS, formatClipSpec, latestClips } from '../video-clips'

export function ClipProgressTable({
  clips,
  segments,
}: {
  clips: VideoClip[]
  segments: VideoClipSegment[]
}): React.JSX.Element {
  const [history, setHistory] = useState(false)
  const [preview, setPreview] = useState<VideoClip>()
  const latest = latestClips(clips, segments)
  const done = latest.filter(c => c.status === VideoClipStatus.SUCCEEDED)
  const active = latest.filter(
    c => c.status === VideoClipStatus.RUNNING || c.status === VideoClipStatus.SUBMITTING,
  )
  const saving = latest.filter(c => c.status === VideoClipStatus.GENERATED)
  const showAll = !latest.length || (history && latest.length < clips.length)
  return (
    <Flex vertical gap={12}>
      <Flex justify="space-between" align="center" gap={12} wrap>
        <Typography.Text strong>
          镜头素材{segments.length > 0 && ` · 当前分为 ${segments.length} 段`}
        </Typography.Text>
        {latest.length > 0 && latest.length < clips.length && (
          <Segmented
            value={history ? 'history' : 'latest'}
            options={[
              { label: '各段最新记录', value: 'latest' },
              { label: `全部版本 (${clips.length})`, value: 'history' },
            ]}
            onChange={key => setHistory(key === 'history')}
          />
        )}
      </Flex>
      {!!latest.length && segments.length > 1 && (
        <Flex align="center" wrap gap={8}>
          <Tag color="green">
            已保存 {done.length}/{segments.length} 段
          </Tag>
          <Tag color={active.length ? 'processing' : undefined}>生成中 {active.length}</Tag>
          <Tag color={saving.length ? 'gold' : undefined}>待下载或保存 {saving.length}</Tag>
          <Typography.Text type="secondary">按各段最新记录统计</Typography.Text>
        </Flex>
      )}
      {!!segments.length && (
        <Typography.Text type="secondary">
          {!latest.length
            ? '当前分段还没有对应素材，以下为历史记录。'
            : showAll
              ? '包含历史分段与旧版本。'
              : '按已保存的分镜范围显示最新记录，是否可复用以生成计划为准。'}
        </Typography.Text>
      )}
      <Table
        size="small"
        scroll={{ x: 660 }}
        rowKey="id"
        dataSource={showAll ? clips : latest}
        pagination={{ pageSize: 8, showSizeChanger: false, hideOnSinglePage: true }}
        columns={[
          {
            title: '分镜范围',
            width: 120,
            render: (_, item) => (
              <div>
                {videoSegmentLabel(item)}
                <br />
                <Typography.Text type="secondary">素材 {item.durationSec} 秒</Typography.Text>
              </div>
            ),
          },
          {
            title: '处理状态',
            render: (_, item) => (
              <Flex vertical gap={4} align="start">
                <Tag
                  color={
                    item.status === VideoClipStatus.SUCCEEDED
                      ? 'success'
                      : item.status === VideoClipStatus.FAILED
                        ? 'error'
                        : item.status === VideoClipStatus.UNKNOWN
                          ? 'warning'
                          : 'processing'
                  }
                >
                  {CLIP_STATUS_LABELS[item.status]}
                </Tag>
                {item.error && (
                  <Typography.Text type="danger" style={{ overflowWrap: 'anywhere' }}>
                    {item.error}
                  </Typography.Text>
                )}
                <Typography.Text type="secondary">{formatDateTime(item.createdAt)}</Typography.Text>
                {item.previousClipId && <Tag>承接上段</Tag>}
                {item.updatedAt && item.status === VideoClipStatus.SUCCEEDED && (
                  <Typography.Text type="secondary">
                    含排队{' '}
                    {Math.max(
                      0,
                      Math.round((Date.parse(item.updatedAt) - Date.parse(item.createdAt)) / 1000),
                    )}{' '}
                    秒
                  </Typography.Text>
                )}
              </Flex>
            ),
          },
          {
            title: '生成规格',
            render: (_, item) => (
              <>
                {formatClipSpec(item)} · {clipAudioLabel(item.audio)}
              </>
            ),
          },
          {
            title: '预览',
            width: 96,
            fixed: 'end',
            render: (_, item) =>
              item.mediaUrl ? (
                <Button
                  icon={<PlayCircleOutlined />}
                  type="link"
                  size="small"
                  aria-label={'播放' + videoSegmentLabel(item)}
                  onClick={() => setPreview(item)}
                >
                  播放
                </Button>
              ) : (
                <Typography.Text type="secondary">暂无</Typography.Text>
              ),
          },
        ]}
      />
      <Modal
        title={preview ? `镜头素材 · ${videoSegmentLabel(preview)}` : '预览'}
        open={!!preview}
        footer={null}
        onCancel={() => setPreview(undefined)}
        destroyOnHidden
      >
        {preview?.mediaUrl && <VideoPlayer src={preview.mediaUrl} />}
      </Modal>
    </Flex>
  )
}
