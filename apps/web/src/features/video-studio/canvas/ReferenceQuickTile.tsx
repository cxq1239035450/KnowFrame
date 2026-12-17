/**
 * @file 参考素材快捷操作缩略卡片
 * @description 渲染首帧图或单张参考图的缩略图、AI 生成徽标、存入素材库与删除确认工具栏及底部标题槽位。
 */
import { CloudUploadOutlined, DeleteOutlined } from '@ant-design/icons'
import { type VideoReferenceImage, VideoReferenceOrigin } from '@knowframe/shared'
import { Button, Flex, Image, Popconfirm, Tag, Tooltip } from 'antd'

export interface ReferenceQuickTileProps {
  image: VideoReferenceImage
  alt: string
  busy: boolean
  deleting: boolean
  name: React.ReactNode
  onDelete: () => void
  onSave: () => void
}

export function ReferenceQuickTile({
  image,
  alt,
  busy,
  deleting,
  name,
  onDelete,
  onSave,
}: ReferenceQuickTileProps): React.JSX.Element {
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
