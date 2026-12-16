/**
 * @file 参考素材快捷操作
 * @description 资产列「管理素材」气泡的内容：首帧图（上传、替换、从素材库选择、删除）与参考图网格（完整预览、就地改名、删除、存入素材库、AI 生成标记），以及上传或从素材库添加参考图（上传默认以文件名命名）。任务执行或审核中修改操作不可用，改名与存入素材库不受限制。首帧起拍时标明首帧图必填，并说明参考图只作用于第 1 段之后的分段。
 */
import {
  CloudUploadOutlined,
  DeleteOutlined,
  PictureOutlined,
  UploadOutlined,
} from '@ant-design/icons'
import {
  VIDEO_IMAGE_MIME_TYPES,
  VideoClipGuideMode,
  type VideoGeneration,
  type VideoReferenceImage,
  VideoReferenceOrigin,
  VideoReferenceRole,
} from '@knowframe/shared'
import {
  App,
  Button,
  Flex,
  Image,
  Popconfirm,
  Skeleton,
  Tag,
  Tooltip,
  Typography,
  Upload,
} from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import {
  useDeleteReferenceImage,
  useReferenceImages,
  useUploadReferenceImage,
} from '../api/reference-images.api'
import { ReferenceImageName } from '../components/ReferenceImageName'
import { ReferenceLibraryModals, type SavingReference } from '../components/ReferenceLibraryActions'
import { FIRST_FRAME_TASK_REFERENCE_NOTE } from '../first-frame-guard'
import { validateViewImage } from '../product-views'
import { defaultReferenceName, remainingReferenceSlots } from '../reference-images'

interface TileProps {
  image: VideoReferenceImage
  alt: string
  busy: boolean
  deleting: boolean
  name: React.ReactNode
  onDelete: () => void
  onSave: () => void
}

function Tile({
  image,
  alt,
  busy,
  deleting,
  name,
  onDelete,
  onSave,
}: TileProps): React.JSX.Element {
  return (
    <figure className="kf-asset-quick__tile">
      <div className="kf-asset-quick__frame">
        <Image src={image.imageUrl} alt={alt} />
        {image.origin === VideoReferenceOrigin.AI_GENERATED && (
          <Tag color="purple" className="kf-asset-quick__badge">
            AI
          </Tag>
        )}
        <Flex className="kf-asset-quick__tools" gap={2}>
          {image.assetId ? null : (
            <Tooltip title="存入素材库">
              <Button
                size="small"
                type="text"
                icon={<CloudUploadOutlined />}
                aria-label={`把${alt}存入素材库`}
                onClick={onSave}
              />
            </Tooltip>
          )}
          <Popconfirm
            title={`删除${alt}？`}
            okText="删除"
            cancelText="取消"
            okButtonProps={{ danger: true }}
            disabled={busy}
            onConfirm={onDelete}
          >
            <Button
              size="small"
              type="text"
              danger
              icon={<DeleteOutlined />}
              aria-label={`删除${alt}`}
              disabled={busy}
              loading={deleting}
            />
          </Popconfirm>
        </Flex>
      </div>
      <figcaption>{name}</figcaption>
    </figure>
  )
}

export function ReferenceQuick({
  generation: g,
}: {
  generation: VideoGeneration
}): React.JSX.Element {
  const { message } = App.useApp()
  const { data: set, isLoading, error } = useReferenceImages(g.id)
  const upload = useUploadReferenceImage()
  const remove = useDeleteReferenceImage()
  const [picking, setPicking] = useState<VideoReferenceRole>()
  const [saving, setSaving] = useState<SavingReference>()

  if (isLoading) return <Skeleton active paragraph={{ rows: 4 }} />
  if (!set) return <Typography.Text type="danger">{getErrorMessage(error)}</Typography.Text>

  const locked = g.running || g.scriptReview.running
  const busy = locked || upload.isPending || remove.isPending
  const remaining = remainingReferenceSlots(set)
  const add = (role: VideoReferenceRole, file: File): void => {
    const invalid = validateViewImage(file)
    if (invalid) {
      message.error(invalid)
      return
    }
    const name = role === VideoReferenceRole.REFERENCE ? defaultReferenceName(file.name) : undefined
    upload.mutate(
      { generationId: g.id, role, file, name },
      {
        onSuccess: () =>
          message.success(
            role === VideoReferenceRole.FIRST_FRAME ? '已设置首帧图' : '已添加参考图',
          ),
        onError: err => message.error(getErrorMessage(err)),
      },
    )
  }
  const del = (imageId: string): Promise<unknown> =>
    remove.mutateAsync(
      { generationId: g.id, imageId },
      {
        onSuccess: () => message.success('已删除'),
        onError: err => message.error(getErrorMessage(err)),
      },
    )
  const uploader = (
    role: VideoReferenceRole,
    label: string,
    primary?: boolean,
  ): React.JSX.Element => (
    <Upload
      accept={VIDEO_IMAGE_MIME_TYPES.join(',')}
      showUploadList={false}
      disabled={busy}
      beforeUpload={file => {
        add(role, file)
        return false
      }}
    >
      <Button
        size="small"
        type={primary ? 'primary' : 'default'}
        icon={<UploadOutlined />}
        disabled={busy}
        loading={upload.isPending && upload.variables?.role === role}
      >
        {label}
      </Button>
    </Upload>
  )
  const picker = (role: VideoReferenceRole, label: string): React.JSX.Element => (
    <Button
      size="small"
      icon={<PictureOutlined />}
      disabled={busy}
      onClick={() => setPicking(role)}
    >
      {label}
    </Button>
  )
  const { firstFrame } = set
  const firstFrameMode = g.clipGuideMode === VideoClipGuideMode.FIRST_FRAME

  return (
    <Flex vertical gap={14}>
      {locked && <Tag color="processing">任务执行中，暂不可增删图片</Tag>}
      <Image.PreviewGroup>
        <section className="kf-asset-quick__section">
          <Flex align="center" justify="space-between" gap={8}>
            <Typography.Text strong>{firstFrameMode ? '首帧图（必填）' : '首帧图'}</Typography.Text>
            <Flex gap={6}>
              {uploader(VideoReferenceRole.FIRST_FRAME, firstFrame ? '替换' : '上传')}
              {picker(VideoReferenceRole.FIRST_FRAME, '素材库')}
            </Flex>
          </Flex>
          {firstFrame ? (
            <div className="kf-asset-quick__grid">
              <Tile
                image={firstFrame}
                alt="首帧图"
                busy={busy}
                deleting={remove.isPending && remove.variables?.imageId === firstFrame.id}
                name={<Typography.Text type="secondary">首帧起拍时用作视频开头</Typography.Text>}
                onDelete={() => void del(firstFrame.id)}
                onSave={() => setSaving({ image: firstFrame, label: '首帧图' })}
              />
            </div>
          ) : firstFrameMode ? (
            <Typography.Text type="danger">
              当前为首帧起拍，请上传首帧图，否则不能审核与生成。
            </Typography.Text>
          ) : (
            <Typography.Text type="secondary">
              未设置，可选；首帧起拍模式下用作视频开头。
            </Typography.Text>
          )}
        </section>
        <section className="kf-asset-quick__section">
          <Flex align="center" justify="space-between" gap={8}>
            <Typography.Text strong>参考图</Typography.Text>
            {remaining > 0 && (
              <Flex gap={6}>
                {uploader(VideoReferenceRole.REFERENCE, '上传', true)}
                {picker(VideoReferenceRole.REFERENCE, '素材库')}
              </Flex>
            )}
          </Flex>
          {firstFrameMode && (
            <Typography.Text type="warning" style={{ fontSize: 12 }}>
              {FIRST_FRAME_TASK_REFERENCE_NOTE}
            </Typography.Text>
          )}
          {set.references.length === 0 ? (
            <div className="kf-asset-empty kf-asset-quick__empty">还没有参考图</div>
          ) : (
            <div className="kf-asset-quick__grid">
              {set.references.map((image, index) => (
                <Tile
                  key={image.id}
                  image={image}
                  alt={`参考图 R${index + 1}`}
                  busy={busy}
                  deleting={remove.isPending && remove.variables?.imageId === image.id}
                  name={
                    <ReferenceImageName
                      image={image}
                      index={index}
                      disabled={remove.isPending && remove.variables?.imageId === image.id}
                    />
                  }
                  onDelete={() => void del(image.id)}
                  onSave={() => setSaving({ image, label: `参考图 ${index + 1}` })}
                />
              ))}
            </div>
          )}
        </section>
      </Image.PreviewGroup>
      <ReferenceLibraryModals
        generationId={g.id}
        picking={picking}
        saving={saving}
        onClosePicker={() => setPicking(undefined)}
        onCloseSaving={() => setSaving(undefined)}
      />
    </Flex>
  )
}
